import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, HashRouter } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import App from "./App.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import { ChatProvider } from "./context/ChatContext.jsx";
import { NetworkProvider } from "./context/NetworkContext.jsx";
import { NotificationProvider } from "./context/NotificationContext.jsx";
import { StoreSettingsProvider } from "./context/StoreSettingsContext.jsx";
import { ThemeProvider } from "./context/ThemeContext.jsx";
import { resolveApiOrigin } from "./api/baseUrl";
import { installKeyboardViewport } from "./utils/keyboardViewport";
import "./index.css";

if (typeof document !== "undefined") {
  const isNativeApp = Capacitor.isNativePlatform();
  document.documentElement.classList.toggle("native-app", isNativeApp);
  document.body.classList.toggle("native-app", isNativeApp);

  if (isNativeApp && typeof navigator !== "undefined") {
    // Native shell is bundled in the APK; a service worker or Cache
    // Storage left by an older build could keep serving the stale
    // shell after an update. Remove both so the new build's shell is
    // what loads. Login/local records are not touched.
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistrations()
        .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
        .catch(() => {});
    }
    if (typeof caches !== "undefined") {
      caches.keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
        .catch(() => {});
    }
  }

  if (!isNativeApp && typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    // Fast-open shell: register after load/idle so first paint is never
    // blocked; repeat opens serve the cached shell instantly (sw.js
    // stale-while-revalidate). API responses are never cached there.
    const registerShell = () => navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (document.readyState === "complete") registerShell();
    else window.addEventListener("load", registerShell, { once: true });
  }

  if (isNativeApp) {
    const viewportMeta = document.querySelector('meta[name="viewport"]');

    if (viewportMeta) {
      viewportMeta.setAttribute(
        "content",
        "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"
      );
    }
  }

  // Keyboard-open layout for every form/page (booking, login,
  // contact, estimate, admin, chat): hide the bottom nav, keep the
  // focused field visible, restore on close. See keyboardViewport.js.
  installKeyboardViewport();

  const apiBaseUrl = resolveApiOrigin();

  // Render free tier sleeps; warm the API while the customer reads the
  // page so booking/login does not eat the whole cold start. One
  // fire-and-forget health ping, idle-time, never on localhost.
  if (apiBaseUrl && !/localhost|127\.0\.0\.1/.test(apiBaseUrl)) {
    const warmUp = () => { fetch(`${apiBaseUrl}/api/health`, { method: "GET" }).catch(() => {}); };
    if ("requestIdleCallback" in window) window.requestIdleCallback(warmUp, { timeout: 4000 });
    else window.setTimeout(warmUp, 1500);
  }
  const hintOrigins = [window.location.origin, apiBaseUrl, "https://res.cloudinary.com"].filter(Boolean);

  hintOrigins.forEach((origin) => {
    if (!document.head.querySelector(`link[rel="preconnect"][href="${origin}"]`)) {
      const link = document.createElement("link");
      link.rel = "preconnect";
      link.href = origin;
      if (origin !== window.location.origin) {
        link.crossOrigin = "anonymous";
      }
      document.head.appendChild(link);
    }

    if (!document.head.querySelector(`link[rel="dns-prefetch"][href="${origin}"]`)) {
      const dnsPrefetch = document.createElement("link");
      dnsPrefetch.rel = "dns-prefetch";
      dnsPrefetch.href = origin;
      document.head.appendChild(dnsPrefetch);
    }
  });
}

const Router = Capacitor.isNativePlatform() ? HashRouter : BrowserRouter;

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Router>
      <ThemeProvider>
        <AuthProvider>
        <NetworkProvider>
          <StoreSettingsProvider>
            <NotificationProvider>
              <ChatProvider>
                  <App />
              </ChatProvider>
            </NotificationProvider>
          </StoreSettingsProvider>
        </NetworkProvider>
      </AuthProvider>
        </ThemeProvider>
    </Router>
  </React.StrictMode>
);
