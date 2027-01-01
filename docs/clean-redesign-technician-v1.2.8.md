# FixHub v1.2.8 — Technician assignment Phase 1, hybrid design (LOCAL ONLY)

Built Jan 1, 2027 from base v1.2.7 (force update, no Later; live was
v1.2.6 at build time). **Not pushed, not deployed, not installed.**
Approved sample: `~/workspace/fixhub-design-sample-jan1`.

## Hybrid design (MJ scope correction, Jan 1, 2027)
- Clean new design ONLY on technician pages (My jobs, job detail,
  Messages, Earnings, Profile, invite, technician chat thread) and
  the Admin technician surfaces (Admin -> Technicians management +
  Assign technician panel). Implemented as `.fx-clean-scope` in
  index.css; the earlier all-pages clean layer was reverted.
- Customer/Admin non-technician pages keep the previous live design
  (gradient/glass, navy default theme restored; saved themes kept).
  Customer/Admin role bars and the bidding gold card accent from the
  over-redesign were reverted with it. No feature/page/button/file/
  data was removed.
- Customer/Admin button clarity (old design kept, label/organize
  only): Alerts and Theme are labeled pills (were icon-only);
  Theme also reachable from the phone Menu; phone Profile routes
  technicians to technician profile; Admin header now labels
  /admin/technicians "Technicians" (was "Admin home"); native
  header Back/Messages/Alerts/Profile labeled; Next action row
  gains a visible "Assign technician" jump button to the assign
  panel; Accept/View details/Message/Call and Profile/Log out stay
  visible and labeled on phone and desktop; desktop nav links no
  longer clip. Secondary items stay minimized in Menu/sidebar
  groups/archives details.
- Proposed removals for MJ approval (NOT done): duplicate Profile/
  Log out inside the phone Menu (already visible in the account
  row), duplicate Messages/Alerts/Profile in native header vs
  bottom nav. Nothing removed without permission.

## Roles
| Role | Sees | Cannot |
|---|---|---|
| Customer | Home, book, my repairs/archives, messages, bidding, profile | Admin/technician screens, assign |
| Admin (MJ) | Everything + Technicians, Assign, final approval, payout | — |
| Technician | Only jobs Admin assigned: Accept/Decline, status, chat on assigned job, proof, own earnings, availability | Assign anyone, admin controls, other techs' jobs, prices/commission/caps |

## Technician Phase 1
- Admin creates (temporary password) or invites (single-use link,
  7 days, hash stored) at Admin → Technicians.
- Skills, availability (Available/Busy/Off), workload cap
  (blank = no cap), commission percent-of-net or fixed — all
  Admin-set; no rate invented (starts 0 until MJ sets it).
- Assign per booking (Admin repair Overview): Me (Admin) /
  Technician (skill-match first, Off/Full blocked with reason) /
  Unassigned, optional job deadline + respond-by hours, optional
  share-customer-contact toggle (hidden by default).
- Technician Accept → In progress, customer sees technician name.
  Decline (optional reason) → back to Unassigned, Admin notified,
  customer never sees the decline. Reassign anytime before completion;
  previous technician loses access + chat immediately.
- Technician status updates (reviewing/in progress/waiting parts/
  ready) + proof upload + work notes → Submit for Admin approval
  (`for_approval`, not completed). Admin Approve & complete with
  amount collected + parts cost → net, technician share, FixHub
  share recorded; or Send back with note. Payout marked paid by Admin.
- Audit: assignment history + repair audit trail + activity log.
- Deactivate: sessions killed, cannot sign in/assign; open jobs
  listed for Admin to reassign. Reactivate supported.
- Privacy/IDOR: technician queries are assignee-scoped in repair,
  conversation, dashboard, earnings; customer contact/email hidden
  unless Admin shares; customer sees technician name only.
- No technician required: Unassigned / Me (Admin) solo flow unchanged.
- Only FixHub share is MJ net profit; technician earnings never enter
  personal finance (no finance integration in this build).

## API
- `POST /api/technicians/invite/accept` (public, rate-limited)
- Admin: `GET/POST /api/technicians/admin`, `PATCH /admin/:id`,
  `POST /admin/:id/deactivate`, `GET /admin/earnings`,
  `POST /repairs/:id/assign|final-approval|payout`
- Technician: `GET /api/technicians/me`, `PATCH /me/availability`,
  `POST /repairs/:id/respond|submit-for-approval`

## Gaps / decisions for MJ
- Commission values, caps, respond-by window: Admin sets per tech/job.
- Technician chat is direct on the assigned job (Admin also in thread);
  tell us if it must be Admin-relayed only.
- No-response reminder is a deadline display + Admin reassign; no
  automatic push reminder job yet (notifications on assign/decline/
  submit/approve/payout exist in-app).
- Invite link is shown to Admin to share; no email sending.
- Live API has no technician endpoints until deploy; APK v1.2.8
  technician screens need the deployed backend.
- Real-phone install/scroll/keyboard check still needed after deploy
  approval (not installed in this build).

## Verification (Jan 1, 2027, local only, MJ go-ahead)
- Backend tests: 145/145 pass (incl. clean-design-scope + button
  label audit). Frontend build: pass.
- Local backend smoke: `/api/health` 200; unauthenticated
  `/api/technicians/admin` 401.
- Screenshots: 13 in `docs/screenshots-v1.2.8-scope-fix/` (9 phone,
  4 desktop), visually audited: customer/admin home previous design
  (clean=false, no role bar), technician + Admin Technicians/assign
  clean (clean=true), light + dark. Earlier all-clean set kept in
  `docs/screenshots-v1.2.8/` for comparison; nothing deleted.
- APK rebuilt same debug signing key as v1.2.7 (cert SHA-256
  `5abc1b91e3bed5786056fb21964fa1f8196f9d3d59cc1b1d1ab492c6f5f91ce1`),
  versionName 1.2.8 / versionCode 20, size 11,241,803 bytes,
  SHA-256 `b204b1be4aea93a0f877a2d3d804e265db3eceb93785df8cdb61d8cd55357e3b`
  (scope-fix + button-clarity rebuild, same v1.2.8/code 20 because
  v1.2.8 was never pushed/deployed/installed; latest = minimum =
  1.2.8, force update no Later).
  `apk-parts` (18) regenerated; reassembled bytes hash-match the APK.
- Not pushed, not deployed, not installed.

## One-line button labels (Jan 1, 2027, MJ go-ahead, local only)
- Global rule in `frontend/src/index.css`: every button/summary/
  button-link label is `white-space: nowrap` (customer/admin/
  technician, phone + desktop, clean scope + previous design).
  Button rows wrap to the next row instead of squeezing a label
  into two lines; phone buttons get slimmer padding/font; icons
  never shrink. Card buttons (chat rows, theme options, choice
  cards) keep stacked title + description, description may wrap.
  Bottom-nav tabs keep icon over a one-line label. Nothing removed.
- Labels shortened (feature kept): Assign technician (Admin only)
  -> Assign technician; Mark done — submit for Admin approval ->
  Submit for Admin approval; Waiting for Admin approval -> Waiting
  Admin approval; Accept invite and set password -> Accept & set
  password; Message your repair desk -> Message FixHub; Ask for a
  revised estimate -> Request new estimate; Add more photos or
  videos -> Add photos or videos; Continue conversation (button)
  -> Continue chat; My pending bookings -> Pending bookings;
  Pending bookings (admin tile) -> Pending; Minimum (quick bid)
  -> Min; Shop pictures (logo, banner, background) -> Shop
  pictures; Starter template: price many services at once ->
  Starter template; Edit skills / cap / commission -> Skills /
  cap / pay; More options (...) x4 -> More options; Unit details
  (optional...) -> Unit details; Advanced options (...) ->
  Advanced options; estimate note presets shortened in frontend +
  backend copies; Theme (light / dark / colors) menu row ->
  Light / dark / colors beside a now-always-labeled Theme button
  (label was hidden below xl); logo "Isabela" drops only under
  420px so FixHub is never clipped (aria-label keeps full name).
- Also fixed: Alerts dropdown overflowed offscreen on phone (now
  fixed inset on phone); technician job page double-unwrapped
  `fetchRepairRequest` and never loaded (now loads); Admin
  Technicians approval link overflowed (title truncates,
  "Review & approve" stays visible).
- Audit: rendered DOM check, 34 routes (customer/admin/
  technician) + repair tabs/settings sections/menu/alerts, at
  320px + 360px + desktop 1280px: zero 2-line button labels,
  zero button overflow/clipping, zero document horizontal
  overflow. Screenshots: 12 narrow-phone (360px) in
  `docs/screenshots-v1.2.8-button-oneline/`.
- Backend tests 148/148 (new `button-oneline.test.js`), frontend
  build pass. APK rebuilt same v1.2.8 / versionCode 20, same debug
  signing key (cert SHA-256
  `5abc1b91e3bed5786056fb21964fa1f8196f9d3d59cc1b1d1ab492c6f5f91ce1`),
  size 11,241,803 bytes, SHA-256
  `813dcf024bb17efed77c33dd658b560f89bdfc89bb657f5bdf7a45e8d7fb1288`
  (supersedes the scope-fix hash above; v1.2.8 still never
  pushed/deployed/installed). `apk-parts` (18) regenerated,
  reassembled bytes hash-match. Not pushed/deployed/installed.
