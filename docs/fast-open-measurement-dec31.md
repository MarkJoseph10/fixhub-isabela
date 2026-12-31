# FixHub fast-open measurement (Dec 31, 2026, local only)

Pattern: cached shell + service worker stale-while-revalidate
(`frontend/public/sw.js`, cache `fixhub-shell-v2`, per-file resilient
install), last-known public settings snapshot in localStorage
(`StoreSettingsContext`, public display only), gzip + cache headers
(`backend/src/middleware/fastOpen.js`, `render.yaml`: hashed assets
immutable 1y, shell/SW no-cache, branding 30d), lazy routes/images,
deferred noncritical (SW registration + API warm-up after load/idle).
API/admin/health/booking/track/payment are never cached: backend sends
`Cache-Control: no-store` on `/api/*`, the SW only handles same-origin
shell/assets/images, booking always posts live.

## Measured locally (Dec 31, 2026)
- Build (current working tree): dist 1,035,595 B total. Initial chunk
  index 241,506 B (gzip 76,493 B), vendor 50,697 B (gzip 17,628 B),
  http 37,131 B (gzip 14,845 B), CSS 61,607 B (gzip 13,218 B).
  HomePage lazy chunk 20,702 B (gzip 6,391 B); admin/bidding/workspace
  chunks load only on their routes.
- Before (HEAD 93bc131 build in a clean worktree): dist 995,830 B,
  index 241,675 B (gzip 76,549 B). Bundle size is roughly unchanged;
  the fast-open gain is repeat-open caching, gzip, and the snapshot,
  not a smaller first download. First load on a cold Render host still
  waits for the host; the shell renders the loading state instantly
  from cache on repeat opens while fresh files load in background.
- Local static serve: shell HTML 2,859 B in ~1 ms (localhost).
- Local API: `GET /api/health` 200 in 8.5 ms; `GET /api/settings/public`
  with `Accept-Encoding: gzip` returned `Content-Encoding: gzip`,
  `Cache-Control: no-store`, 863 B on the wire.
- Degraded/API-down: with the API unreachable, the home page still
  renders fully (navbar, hero, booking form, services) from fallback/
  last-known public settings — screenshot
  `docs/screenshots-compact-dec31/home-desktop-api-down.png`. Booking
  submit still requires the live API; nothing is queued or faked.
- Light theme phone: navbar/cards/inputs readable, minimized sections
  intact — screenshot `docs/screenshots-compact-dec31/home-phone-light.png`.

## Not measured / honest limits
- No live Render cold-start timing in this pass (local only, no push).
  Render free-tier wake-up remains the main first-open delay; the
  idle health warm-up and cached shell reduce repeat-open pain only.
- No keep-alive ping abuse, no paid hosting (per MJ Dec 31 pattern).
