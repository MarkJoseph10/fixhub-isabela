// FixHub fast-open shell (Dec 31, 2026). Repeat opens render the
// cached shell instantly while a fresh copy loads in the background.
// API/auth/booking/track/payment responses are NEVER cached: only
// same-origin GET shell, hashed assets, and images live here.
const CACHE = "fixhub-shell-v9";
const SHELL = ["/", "/index.html", "/manifest.webmanifest", "/favicon.svg", "/branding/pwa-icon-192.png", "/branding/pwa-icon-512.png"];
self.addEventListener("install", (event) => {
  // Cache each shell file on its own: one missing/failed file (degraded
  // first load, slow host) must not reject the whole install and leave
  // repeat opens with no cached shell at all.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.allSettled(SHELL.map((path) => cache.add(path)));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API/backend: network only
  if (url.pathname.startsWith("/api/")) return;
  const isNav = req.mode === "navigate";
  const isHashedAsset = url.pathname.startsWith("/assets/");
  const isImage = /\.(png|jpe?g|webp|svg|ico)$/i.test(url.pathname);
  if (!isNav && !isHashedAsset && !isImage) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(isNav ? "/index.html" : req, { ignoreSearch: isNav });
    const network = fetch(req).then(async (res) => {
      if (res && res.ok) {
        await cache.put(isNav ? "/index.html" : req, res.clone());
      }
      return res;
    }).catch(() => null);
    if (cached) {
      event.waitUntil(network); // stale-while-revalidate
      return cached;
    }
    const fresh = await network;
    if (fresh) return fresh;
    if (isNav) {
      const shell = await cache.match("/index.html");
      if (shell) return shell;
    }
    return new Response("Offline. Reconnect and try again.", { status: 503, headers: { "Content-Type": "text/plain" } });
  })());
});

// Browser-alert tap: focus the open FixHub tab and go to the exact
// chat/notification link, or open a new tab on that link.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "/notifications";
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) {
      if ("focus" in client) {
        await client.focus();
        if ("navigate" in client) {
          try { await client.navigate(link); } catch { /* cross-origin guard */ }
        }
        return;
      }
    }
    await self.clients.openWindow(link);
  })());
});
