// Guest contact threads saved on this device (no account needed).
// Each entry is the reference + private access token returned once at
// contact submit/recovery. The token opens exactly one conversation;
// it is never sent anywhere except as the Bearer token for that
// thread's own endpoints. Losing it is recoverable with reference +
// email/contact number, which rotates (revokes) the old token.

export const GUEST_CONTACT_STORAGE_KEY = "fixhub-guest-contact-threads";
const MAX_SAVED_THREADS = 10;
const CHANGED_EVENT = "fixhub-guest-contact-changed";

export function loadGuestContactThreads() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(GUEST_CONTACT_STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry) => entry && typeof entry.reference === "string" && typeof entry.token === "string" && entry.token
    );
  } catch {
    return [];
  }
}

function persist(threads) {
  try {
    window.localStorage.setItem(
      GUEST_CONTACT_STORAGE_KEY,
      JSON.stringify(threads.slice(0, MAX_SAVED_THREADS))
    );
  } catch {
    // Storage full/blocked: the private link still works this session.
  }
  window.dispatchEvent(new Event(CHANGED_EVENT));
}

export function saveGuestContactThread({ reference, token, expiresAt = "" }) {
  if (!reference || !token) return loadGuestContactThreads();
  const rest = loadGuestContactThreads().filter((entry) => entry.reference !== reference);
  const next = [
    { reference, token, expiresAt: expiresAt || "", savedAt: new Date().toISOString() },
    ...rest
  ];
  persist(next);
  return next;
}

export function removeGuestContactThread(reference) {
  const next = loadGuestContactThreads().filter((entry) => entry.reference !== reference);
  persist(next);
  return next;
}

export function findGuestContactThread(reference = "") {
  const threads = loadGuestContactThreads();
  if (reference) {
    return threads.find((entry) => entry.reference === reference) || null;
  }
  return threads[0] || null;
}

// Nudge badge pollers to re-check now (e.g. after marking read).
export function notifyGuestContactThreadsChanged() {
  window.dispatchEvent(new Event(CHANGED_EVENT));
}

export function onGuestContactThreadsChanged(callback) {
  window.addEventListener(CHANGED_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(CHANGED_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

// Private link for copy/share: token in the fragment, which browsers
// never send to the server. On the native app the route itself lives
// in the hash, so the token rides as a hash-route query value there.
export function buildGuestContactPrivateLink(reference, token, { native = false } = {}) {
  const ref = encodeURIComponent(reference || "");
  if (native) {
    return `${window.location.origin}/#/contact/thread?ref=${ref}&t=${encodeURIComponent(token || "")}`;
  }
  return `${window.location.origin}/contact/thread?ref=${ref}#t=${encodeURIComponent(token || "")}`;
}

// Read a token arriving via private link: web fragment (#t=...) or
// native hash-route query (?t=...). Returns "" when absent.
export function readGuestContactTokenFromUrl(searchParams) {
  const fromQuery = searchParams?.get?.("t") || "";
  if (fromQuery) return fromQuery;
  const hash = window.location.hash || "";
  const match = hash.match(/[#&]t=([^&]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}
