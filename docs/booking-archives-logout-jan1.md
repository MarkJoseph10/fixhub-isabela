# FixHub booking archives + visible logout/buttons — Jan 1, 2027 (v1.2.4, local only)

MJ approved plan implemented locally in `~/workspace/fixhub-isabela`.
**Not pushed, not deployed, not installed.** Live/installed stays v1.2.3
(scroll fix). Next version prepared: **v1.2.4 / versionCode 16**,
minimum gate unchanged (1.2.0).

## Booking archives (admin + customer)

Grouping is by status only (`frontend/src/utils/repairs.js`
`REPAIR_ARCHIVE_GROUPS`), so finishing or cancelling a job moves it
out of Pending automatically — no DB migration, history untouched.

- **Pending bookings** — hindi pa tapos only: `pending` (new),
  `reviewing` (accepted/diagnosis), `quoted`, `approved`, `scheduled`,
  `in_progress`, `waiting_parts`, `ready_for_pickup`.
  Admin `/admin/repairs`, customer `/repairs`.
  Card actions visible and labeled: Accept booking (new), View
  details, Message, Call (was icon-only).
- **Completed archive** — own page/tab/count/search/status
  filter/sort. Admin `/admin/repairs/completed`, customer
  `/repairs/completed`. Auto-move on complete (message confirms
  "Moved to the Completed archive"). Admin detail is read-only
  (fieldset disabled: details/chat/pictures/payment/warranty viewable,
  edit controls dead, links/picture-open/chat scroll alive) with a
  labeled **Reopen booking** (reason required; completed →
  in_progress). Card: View details / View chat / Call / Reopen.
- **Cancelled archive** — separate page/tab/count/search/filter/sort,
  never mixed with completed. Admin `/admin/repairs/cancelled`,
  customer `/repairs/cancelled`. Includes `cancelled` + `rejected`
  (rejected quote is closed work; its own status filter keeps it
  distinct). Reopen → reviewing, reason required. Backend transition
  guard already only allowed admin reopen with a note — reused, not
  weakened.
- Tabs with live counts on every list page; quick pending filters only
  on Pending; booking form only on customer Pending.
- Admin home: new bookings first (Accept/View/Message/Call), then
  Pending/active + Ready for pickup tiles, archives minimized in a
  collapsed strip with counts + minimized Archives group. Sidebar:
  Pending bookings / Completed archive / Cancelled archive links.
- Customer detail auto-open now picks the first booking of the
  current group only (was: first repair overall, so the Completed
  archive could show a pending job in its detail pane — found and
  fixed via screenshots).

## Visible Profile / Log out

Root causes found: Profile page had **no Log out at all**; navbar
Profile/Log out/Log in were `hidden md:inline-flex` (phone: hamburger
only); native header had no Profile; admin bottom nav had no Profile
tab; admin sidebar had no account/logout.

- New shared `AccountCard`: name, role (Admin/Customer), email,
  Profile, Settings (Shop settings admin / Account settings
  customer), labeled **Log out** with confirm (Yes, log out / Stay
  logged in). On Profile page (also in its error state) and admin
  sidebar/drawer.
- Web navbar: phone gets its own account row (Profile + Log out
  full-width halves, or Log in / Create account); desktop top bar
  keeps Profile + Log out. Menu shows "Signed in as name · role",
  Profile, Settings, Log out. First attempt squeezed everything into
  the logo row and overlapped at 390px — screenshot-caught, fixed
  with the two-row header.
- Native header: labeled Profile pill (or Log in) always visible;
  theme picker moved out (still in Profile page + admin sidebar).
- Bottom nav: admin Home/Repairs/Bidding/Messages/**Profile**
  (Alerts stays on header bell + admin-home banner); customer
  already had Profile.
- Log out clears: auth token (localStorage + native Preferences),
  push token, guest repair session, cart, recently viewed, guest bid
  identity, sessionStorage; chat/notifications already drop the
  previous user. Kept: theme, public shop-settings cache, watchlist
  ids, update dismissals. Lands on `/auth`; login again verified.

## Button audit (all pages)

Fixed: Call icon-only → labeled Call (queue card, admin home, repair
detail, archive banner); chat **Take photo was hidden on phone**
(`hidden sm:inline-flex` in MessagesPage + RepairChatPanel) → visible;
Share listing icon-only → labeled Share; Facebook Page button hidden
on phone home → visible; admin Menu icon-only → labeled Menu (both
layouts); navbar Menu labeled. No `hidden sm/md:inline-flex` important
actions remain (theme picker minimized on phone navbar by design —
in Profile). Organized admin, fullscreen chat, scroll fix,
force-update, fast-open, themes preserved (existing tests green).

## Verification

- Backend: **125/125 tests pass** (`npm test`), including new
  `backend/test/booking-archives-logout.test.js` (7 tests: grouping,
  routes, read-only/reopen contracts, visible logout, private-data
  clearing, button audit, v1.2.4 manifests). One pre-existing
  time-bomb fixture fixed (phase2-anti-bogus fixed Jan 1 2027 date →
  relative future date).
- Frontend build: `vite build` OK.
- Screenshots + interactions: headless Chromium, mock API, phone
  390x844 + desktop 1280x900, **22/22 checks pass**
  (`docs/screenshots-archives-logout-jan1/`, results.json): admin
  pending/completed/cancelled/detail/home/profile/logout-confirm,
  reopen form + reopen moves back to Pending, logout → /auth with
  session/private cleared + theme kept, login again, customer
  pending/completed/cancelled/profile, desktop admin
  pending/completed/profile + customer completed. No phone
  horizontal overflow.
- Graphify: queried before edits; updated after —
  **2027-01-01, 2571 nodes / 7404 edges / 105 communities**
  (was 2559/7355/99).

## APK v1.2.4 (local only)

- `FixHub-v1.2.4.apk` + `backend/public/downloads/fixhub-release.apk`,
  11,216,466 bytes, versionCode 16 / versionName 1.2.4
  (aapt2 badging verified), zipalign OK.
- SHA-256 `afa485bc1928dc48a59677ab600e15845eacddda0e2e6d01114eb92da703a094`;
  base64 parts regenerated (18 parts) and reassembly hash verified
  identical, so `/downloads/fixhub-release.json` size/hash will match
  the served bytes when deployed. All version manifests agree
  (gradle, manual build, store settings default, frontend defaults);
  minimum gate stays 1.2.0.
- Same signing key as v1.2.3 (cert SHA-256
  `5abc1b91e3bed5786056fb21964fa1f8196f9d3d59cc1b1d1ab492c6f5f91ce1`,
  still debug-signed) — installs over v1.2.3 without uninstall.

## Not done / next

- Push/deploy/install v1.2.4 — needs MJ go. Real-phone check after
  install: pending/completed/cancelled tabs, Profile + Log out,
  reopen, scroll.
- Archive counts/search cover the latest 100 repairs the list API
  returns (existing limit; page warns when hit).
