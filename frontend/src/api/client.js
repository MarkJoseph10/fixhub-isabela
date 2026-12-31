import axios from "axios";
import { resolveApiBaseUrl } from "./baseUrl";
import { clearStoredAuthToken, getStoredAuthTokenSync } from "../utils/authStorage";
import { shouldHandleUnauthorized } from "../utils/authSession";

// Hard timeout so no screen (login included) can spin forever when the
// API is asleep or unreachable. 30s still leaves room for a Render
// cold start; the UI shows a clear English error + Retry after that.
export const API_TIMEOUT_MS = 30000;

const api = axios.create({
  baseURL: resolveApiBaseUrl(),
  timeout: API_TIMEOUT_MS
});

let isHandlingUnauthorized = false;

api.interceptors.request.use((config) => {
  const token = getStoredAuthTokenSync();

  // Guest repair chat calls carry their own scoped guest token; the
  // account token must never overwrite it (or a signed-in customer
  // tracking a guest booking would lose the thread).
  if (token && !config.__fixhubSkipAuth) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Remember which session this request belongs to, so a late 401 from
  // an old session cannot clear a token saved by a newer sign-in.
  config.__fixhubAuthToken = token;

  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = error?.config?.url || "";
    // /auth/me is the session check itself; AuthContext owns its result
    // (including clearing a dead token), so the interceptor must not
    // also bounce the user for it.
    const isAuthAttempt = /\/auth\/(login|register|google|facebook|forgot-password|reset-password|me)(\?|$)/.test(requestUrl);
    const sentToken = error?.config?.__fixhubAuthToken || "";
    const isCurrentSession = shouldHandleUnauthorized(sentToken, getStoredAuthTokenSync());
    if (error?.response?.status === 401 && !isAuthAttempt && !error?.config?.__fixhubSkipAuth && isCurrentSession && !isHandlingUnauthorized) {
      isHandlingUnauthorized = true;
      void clearStoredAuthToken(sentToken);

      if (typeof window !== "undefined") {
        // Native builds use hash routing: the pathname stays "/" and the
        // route lives in the hash, so check both before redirecting.
        const currentRoute = `${window.location.pathname}${window.location.hash}`;
        const onAuthPage = currentRoute.includes("/auth");
        // Background polls on public pages must not yank a guest (or a
        // customer reading the home page) to login. Only bounce when
        // the current screen actually requires a session.
        const routePath = window.location.hash.startsWith("#/")
          ? window.location.hash.slice(1).split("?")[0]
          : window.location.pathname;
        const onProtectedPage = ["/admin", "/repairs", "/messages", "/notifications", "/profile"].some(
          (prefix) => routePath === prefix || routePath.startsWith(`${prefix}/`)
        );
        if (!onAuthPage && onProtectedPage) {
          if (window.location.hash.startsWith("#/")) {
            window.location.hash = "#/auth?session=expired";
          } else {
            const nextPath = `${window.location.pathname}${window.location.search}`;
            window.location.assign(`/auth?session=expired&from=${encodeURIComponent(nextPath)}`);
          }
        }
      }

      window.setTimeout(() => {
        isHandlingUnauthorized = false;
      }, 250);
    }

    // Cold-start retry (Phase 4/5): a sleeping free-tier API answers
    // 503 "booting" or drops the first connection. Retry idempotent
    // GETs once after a short wait instead of showing a dead error;
    // writes are never auto-retried (no double booking/bid risk).
    const config = error?.config;
    const method = String(config?.method || "get").toLowerCase();
    const isColdStart =
      error?.response?.status === 503 || (!error?.response && error?.code !== "ECONNABORTED");
    if (config && method === "get" && isColdStart && !config.__fixhubColdRetry) {
      config.__fixhubColdRetry = true;
      return new Promise((resolve) => setTimeout(resolve, 3000)).then(() => api(config));
    }

    return Promise.reject(error);
  }
);

export default api;
