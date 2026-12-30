import { Capacitor } from "@capacitor/core";

// Env vars always win: VITE_API_URL for the website build and
// VITE_NATIVE_API_URL for the Capacitor/APK build. That keeps the currently
// deployed site/app pointed at the existing live API until the Render
// services are renamed; only the fallbacks below use the brand API URL.
// Before the rename, set VITE_NATIVE_API_URL to the current live API URL
// when building an APK that must talk to the not-yet-renamed service.
const LOCAL_API_URL = "http://localhost:5000/api";
const BRAND_API_URL = "https://fixhub-isabela-api.onrender.com/api";

function isLocalHostname() {
  if (typeof window === "undefined") {
    return true;
  }

  return ["localhost", "127.0.0.1"].includes(window.location.hostname);
}

function isCapacitorWebView() {
  if (Capacitor.isNativePlatform()) {
    return true;
  }

  if (typeof window === "undefined") {
    return false;
  }

  const { protocol, hostname, port } = window.location;

  if (protocol === "capacitor:" || protocol === "ionic:") {
    return true;
  }

  // Capacitor Android apps commonly serve bundled assets from http://localhost
  // without a dev-server port. Treat that shell as native so it uses the live API.
  return hostname === "localhost" && !port;
}

function isUnreachableFromDevice(url) {
  // An APK (or a deployed website) can never reach a localhost/LAN API
  // baked in from a dev .env file. That misconfiguration showed up as
  // "couldn't reach the server" on login, so ignore such URLs outside
  // local web development and fall back to the live brand API.
  try {
    const { hostname } = new URL(url);
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "0.0.0.0" ||
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)
    );
  } catch {
    return true;
  }
}

function getConfiguredApiUrl() {
  if (isCapacitorWebView()) {
    const configured =
      import.meta.env.VITE_NATIVE_API_URL || import.meta.env.VITE_API_URL || "";
    return configured && !isUnreachableFromDevice(configured)
      ? configured
      : BRAND_API_URL;
  }

  if (import.meta.env.VITE_API_URL) {
    const configured = import.meta.env.VITE_API_URL;
    if (!isLocalHostname() && isUnreachableFromDevice(configured)) {
      return BRAND_API_URL;
    }
    return configured;
  }

  // No env configured: local dev talks to the local backend, any deployed
  // hostname falls back to the brand API instead of a dead localhost URL.
  return isLocalHostname() ? LOCAL_API_URL : BRAND_API_URL;
}

function parseApiUrl(value) {
  try {
    return new URL(value);
  } catch {
    if (typeof window !== "undefined") {
      return new URL(value, window.location.origin);
    }

    return new URL(LOCAL_API_URL);
  }
}

export function resolveApiBaseUrl() {
  const url = parseApiUrl(getConfiguredApiUrl());

  return url.toString().replace(/\/+$/, "");
}

export function resolveApiOrigin() {
  return resolveApiBaseUrl().replace(/\/api\/?$/, "");
}
