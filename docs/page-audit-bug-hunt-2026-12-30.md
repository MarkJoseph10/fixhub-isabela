# FixHub page audit + bug hunt + optimization (Dec 30, 2026)

Local only, not pushed. Every routed page was rendered with a mock API
in headless Chrome at phone (390px) and desktop (1024/1280px), in
Navy (dark), Light, Pink, and Sunset themes: public (home, track,
estimate, queue, contact, privacy, terms, download), auth (login,
reset password, OAuth callbacks), customer (repairs, messages,
notifications, profile), and admin (repairs, queue, inventory,
estimate rates, costing, customers, backup, messages, activity log,
settings). No horizontal overflow and no blank pages after fixes.

## Page fixes

- Messages, Notifications, and customer Repairs had no page shell
  (content touched the screen edges). Added `page-shell` padding.
- Desktop navbar overflowed at 1024-1280px (8 links + profile/logout).
  Shortened labels (Track/Admin/App) and compact pills at `lg`.
- Admin sidebar stacked full-width between `lg` and `xl`; grid now
  starts at `lg`. Mobile admin header slimmed.
- Download page used a plain "FH" box, no theme picker, stale
  "Version 1.0", and a hardcoded dark panel that broke light-theme
  contrast. Now uses FixHubLogo, ThemePicker, fx buttons, v1.1.0.
- Auth page duplicated the logo under the navbar; Facebook button
  text was pale-on-light in light themes. Both fixed.
- Undefined `section-eyebrow/title/description` classes made
  Notifications and Activity Log headings render unstyled; defined
  them in `index.css`. Stat cards are 2-column on phone.
- Tagalog leaks removed: Queue "Tapos na", Costing "Lahat ng paid",
  Inventory "Cost (puhunan)", Admin Queue "Bagong walk-in" /
  "(admin lang)", Phase 3 consent "(admin lang)", Profile "across
  the store", RepairWorkspace seller-availability copy.
- `/#book` links broke in the APK (HashRouter owns the hash). All
  book-repair links now use `/?book=1` + scroll effect; in-page
  anchors are buttons.
- Claim-code UI: customer now only sees/shows the code; the shop
  verifies it (matches the backend fix below).
- Dead "Open chat" buttons now open the real Messages page for that
  repair (the old chat widget is mounted nowhere). Chat and
  notification state clear on logout so the next user on the same
  tab/device does not see the previous user's threads or alerts.
- Profile and admin Settings no longer render a blank saveable form
  after a load failure; saving is blocked and Retry is shown.
  Announcement and hero headline/description settings are now wired
  into the home page. GCash settings are labelled admin-record only
  because public settings intentionally hide payment details.
- OAuth callbacks no longer post twice or rewrite the URL back to
  `/auth` after a successful redirect; errors have a Back to sign in
  link. Auth mode switching keeps the typed contact, submit/forgot
  have in-flight guards, register validates password length and
  birthday, already-signed-in users are redirected, and native app
  sign-in explains that Google/Facebook open on the website.
- Reset password validates length/match and locks after success.
  A saved session that cannot be checked because the server is
  waking up now shows a Retry screen instead of bouncing to login.
- Notifications pagination no longer destroys already-loaded pages
  on mark-read/reload, load-older uses the last loaded page, filters
  do not reset pagination, and load failures show Retry instead of
  a false empty state.
- Repair form drafts reset only when switching to a different
  repair, not on every refresh of the same repair. Booking-options
  failure no longer blanks the repairs list; invalid repair links
  and the latest-100 cap are surfaced. Clipboard failures are
  reported with the request number.
- Admin Queue/Inventory/Estimate/Costing and public Queue errors
  have real Retry buttons. A save that succeeds but whose list
  refresh fails no longer reads as "not saved" (duplicate risk).
  Estimate rates validate min <= max; blank walk-ins are rejected.
- Native tablet widths keep header/bottom navigation. The native
  network banner uses repair wording and Retry reloads. The 401
  interceptor only bounces from protected pages, not public pages.
- Contact track link uses the router (APK-safe), loading screens
  have a spinner and `aria-live`, notification bell and message
  attachment buttons expose accessible labels/state, and remaining
  seller/Tagalog copy in routed pages was cleaned up.

## Bugs found and fixed (backend)

- **Critical:** realtime chat events matched role OR user, so one
  customer's `conversation.updated` (full messages) broadcast to
  every logged-in customer. UserId recipients now match only that
  user; role matching is for role-only recipients (admins).
- **Critical:** `POST /api/users//seller/apply` (double slash)
  bypassed the repair-only 410 blocks and reached seller/wishlist/
  checkout handlers, including GCash/bank payment details. Paths are
  now slash-collapsed before routing. Regression test added.
- Claim OTP: customer could self-verify pickup; expired OTP never
  regenerated; no status check. Now shop-side only, status must be
  `ready_for_pickup`, expired codes regenerate.
- Finalize: absent `partsUsed` wiped all parts; client-controlled
  `stockDeducted` could invent inventory; negative/NaN quantity,
  cost, and warranty days accepted; invalid status silently became
  `ready_for_pickup`; `paidAt` overwritten every finalize. All fixed.
- Slot/schedule overlap checks were skipped for solo repairs
  (`seller: null`), allowing double-booking the one technician.
  Now checked against all active repairs.
- Quote: negative/NaN fees, quoting completed/cancelled repairs,
  and payment method/reference being wiped are fixed.
- Google login: access tokens now audience-checked, `email_verified`
  required, and first-time Google link clears a pre-existing local
  password (pre-hijacking guard).
- Sessions: `tokenVersion` in JWT, bumped on password reset/change
  and admin credential change; old tokens are rejected.
- Customer serialization no longer includes internal part cost,
  inventory state, technician notes, audit trail, or parts-cost
  total.
- `Boolean("false")` traps (photo consent, rate/part active) fixed.
- Public estimate no longer shares the tracking rate limiter.
- Track-repair phone matching accepts `917xxxxxxx` for stored
  `0917xxxxxxx`.
- Activity-log CSV formula injection neutralized.
- Inventory link/unlink and queue numbering are serialized with an
  in-process lock (single Render instance) against double-deduct,
  double-restock, and duplicate queue numbers.
- Failing security test was a false positive (favicon version
  string contains "123"); assertion fixed. Backend tests: 48/48.

## Performance (before -> after)

- `dist` total: 1.7MB -> 1.2MB.
- AdminLayout chunk: 133.7kB -> 6.4kB (framer-motion removed from
  routed code; drawer is CSS animation now).
- CSS: 77.9kB -> 55.6kB (Tailwind scans only routed/reachable code;
  unrouted marketplace pages stay on disk but no longer ship CSS).
- Removed unreferenced `public/branding/logo-1024.png` (461kB from
  dist and APK assets; regenerate via
  `frontend/scripts/generate-logo-assets.py` if ever needed).
  PWA icons losslessly optimized (192: 26.8->23.0kB, 512:
  127.6->110.6kB).
- Native-only managers (push/back-button/update/network) and
  NativeAppHeader are lazy chunks mounted only in the APK; web
  visitors no longer download Capacitor plugin code. Final index
  chunk 336.2kB -> 240.5kB (gzip 109.7kB -> 76.4kB) + vendor
  50.6kB + http 37.1kB (vendor/http split for long-term caching).
- Phase 3 admin panel lazy-loaded out of the customer repairs page
  (RepairWorkspace 132.9kB -> 120.2kB, gzip 27.6kB).
- Repair options are cached for 60 seconds with in-flight dedupe,
  so home/estimate/workspace navigation does not refetch them.
- Live background: smaller/less blur and no grid animation on
  phones, third blob hidden on phones, animation paused in hidden
  tabs. Queue/notification/chat polling skips hidden tabs.
- Render cold start: one idle-time `/api/health` warm-up ping on
  non-local hosts so booking/login does not eat the full wake-up.
- 48 of 127 frontend source files are unreachable (marketplace/
  seller/installment pages and components). They are not bundled;
  they were left on disk per Phase 2 decision, only excluded from
  Tailwind scanning. Deleting them is a separate MJ decision.

## Verification

- Frontend production build passes (`npm run build`).
- Backend tests pass: 48/48 (`cd backend && npm test`).
- Graphify queried before edits and updated after edits on
  Dec 30, 2026: 2,035 nodes, 5,752 edges, 98 communities.
  Warning: one SQL file contributes nothing because the optional
  `tree_sitter_sql` extractor dependency is not installed.
- Screenshots: `~/workspace/your_files/fixhub-audit-2026-12-30/`
  (home light phone, admin light desktop, download navy phone,
  messages light phone, admin costing navy phone, auth navy phone).
- Local only. Nothing was pushed or deployed. The APK needs a
  rebuild/reinstall to receive frontend/native changes.

## Remaining risks (not fixed here)

- Whole-document JSON overwrite without optimistic locking:
  concurrent edits can still lose updates. Needs version column or
  transactions; stock/queue lock above only covers single instance.
- No state-transition table for repair status (admin can still move
  cancelled -> completed, customer cancel rules are loose).
- Guest repairs cannot approve/reject quotes (no public path).
- Rate limiting is in-memory and keyed partly by attacker-controlled
  fields; per-IP buckets and shared store would harden it.
- Profile email/phone change has no verification; phone uniqueness
  is not enforced.
- Load-all queries (costing, customer search, exports) and
  full-message conversation payloads will slow down as data grows.
- Postgres SSL `rejectUnauthorized: false`; no HSTS/CSP yet.
- Backup is CSV-only with no restore; not a full backup.
- Chat still has medium race/polling edges (older polls can win,
  typing updates are heavy, switching threads clears drafts), and
  Phase 3 forms can go stale after parent refresh. These need a
  focused chat/Phase 3 pass with live interaction testing.
- Conversation payloads still return full message history on
  send/read/typing; duplicate-thread and abuse-rate-limit hardening
  remains open.
- Settings validation still needs stricter URL/number checks, and
  upload memory/concurrency caps remain open.
