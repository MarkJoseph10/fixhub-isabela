import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";

export const AUTH_TOKEN_KEY = "fixhub-token";

// Private per-account data cleared on log out (MJ Jan 1, 2027), so the
// next person on this phone/browser never sees the last account's
// guest repair session, cart, recent items, or guest bid identity.
// Kept on purpose: theme, public shop settings cache, watchlist
// listing ids, and update/install dismissals (not private).
export const PRIVATE_LOCAL_KEYS = [
  "fixhub-guest-repair",
  "fixhub-guest-contact-threads",
  "fixhub-cart",
  "fixhub-cart-selected",
  "fixhub-recently-viewed",
  "fixhub-bidding-my-bids",
  "fixhub-bidding-guest"
];

export function clearPrivateLocalData() {
  if (!canUseWindow()) return;
  for (const key of PRIVATE_LOCAL_KEYS) {
    try { window.localStorage.removeItem(key); } catch { /* storage unavailable */ }
  }
  try { window.sessionStorage.clear(); } catch { /* storage unavailable */ }
}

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
  // A sign-in may have saved a fresh token while Preferences was being
  // read; never overwrite it with the older native copy.
  const current = getStoredAuthTokenSync();
  if (current) {
    return current;
  }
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

// Native Preferences writes are serialized so a slow remove from an
// old session can never land after (and erase) a newer sign-in's set.
let nativeWriteQueue = Promise.resolve();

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
    const write = nativeWriteQueue.then(() =>
      withTimeout(
        token
          ? Preferences.set({ key: AUTH_TOKEN_KEY, value: token })
          : Preferences.remove({ key: AUTH_TOKEN_KEY }),
        3000,
        null
      )
    );
    nativeWriteQueue = write.catch(() => {});
    await write;
  }
}

export async function clearStoredAuthToken(expectedToken) {
  // When the caller names the token it meant to clear, only clear if
  // that token is still the stored one. A newer sign-in may have saved
  // a fresh token while a stale session check was in flight; clearing
  // unconditionally would log the new session straight back out.
  if (expectedToken !== undefined && getStoredAuthTokenSync() !== (expectedToken || "")) {
    return false;
  }

  await persistAuthToken("");
  return true;
}
