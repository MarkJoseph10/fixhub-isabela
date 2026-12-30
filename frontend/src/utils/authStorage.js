import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";

export const AUTH_TOKEN_KEY = "fixhub-token";

function canUseWindow() {
  return typeof window !== "undefined";
}

export function getStoredAuthTokenSync() {
  if (!canUseWindow()) {
    return "";
  }

  return window.localStorage.getItem(AUTH_TOKEN_KEY) || "";
}

export async function hydrateStoredAuthToken() {
  const existing = getStoredAuthTokenSync();
  if (existing) {
    return existing;
  }

  if (!Capacitor.isNativePlatform()) {
    return "";
  }

  const { value } = await withTimeout(Preferences.get({ key: AUTH_TOKEN_KEY }), 3000, { value: "" });
  if (value && canUseWindow()) {
    window.localStorage.setItem(AUTH_TOKEN_KEY, value);
  }

  return value || "";
}

function withTimeout(promise, ms, fallback) {
  return Promise.race([
    Promise.resolve(promise).catch(() => fallback),
    new Promise((resolve) => setTimeout(() => resolve(fallback), ms))
  ]);
}

export async function persistAuthToken(token) {
  if (canUseWindow()) {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  }

  if (Capacitor.isNativePlatform()) {
    // localStorage above already saved the token synchronously; the
    // native Preferences copy is best-effort and must never hang or
    // fail an otherwise successful login.
    await withTimeout(
      token
        ? Preferences.set({ key: AUTH_TOKEN_KEY, value: token })
        : Preferences.remove({ key: AUTH_TOKEN_KEY }),
      3000,
      null
    );
  }
}

export async function clearStoredAuthToken() {
  await persistAuthToken("");
}
