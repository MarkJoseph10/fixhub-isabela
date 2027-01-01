# Booking audit fix — Jan 1, 2027 (v1.3.4 local, not deployed)

All 12 gaps from the booking acceptance audit fixed locally. No deploy,
no push, no install, nothing removed (secondary tools live behind More).

## Backend
- Guest token endpoints: `PATCH /api/repairs/guest/quote/respond`,
  `PATCH /api/repairs/guest/slots/:slotId/book`, `PATCH /api/repairs/guest/claim`
  (Bearer guest token, token picks the repair, account booking 403,
  tampered token 401). Track serialize adds quote breakdown + future
  availableSlots, no contact/claim leak.
- Duplicate race: `submissionDedupeKey` unique (model + partial unique
  index in schema.sql), in-process mutex, conflict returns existing,
  dedupe before file upload. PH phone normalized (+63/63/9xx -> 09xx,
  `contactNormalized`). No-key content dedupe 10 min (same contact +
  device + issue), excludes cancelled/rejected.
- Past direct schedule rejected; past slot book/reschedule rejected.
- ₱0 quote blocked unless explicit Free/warranty + reason
  (`isFreeQuote` + `freeReason`); negative fees blocked.
- Assign change after a saved decision requires reason + confirm,
  history recorded. Quote requires saved diagnosis; payload
  technicianNotes cannot satisfy/overwrite it. Diagnosis edit after
  save requires reason, `diagnosis_edited` history, no customer leak.
- Progress truth: `adminOpenedAt` set on first Admin detail view;
  pending unopened = Pending step, opened = Accept (Step 3 of 16,
  Done: Pending · Open).

## Frontend
- One page per step: progress header (Step X of 16, current, next
  greyed, Done line), only current step card, one sticky main button,
  Back to list, chat icon, More menu (own views for correction/cancel/
  deposit/history/receipt/details/pictures/earnings). No minimized
  sections, no scroll-only sticky shortcuts, no duplicate main actions,
  Scheduled page no longer shows editable schedule forms at Start.
- Confirm sheets replace every confirm checkbox in the booking flow.
- Admin Pending: cards on first phone screen, one Open button per
  card, search/filter/sort/archive behind one Filter button, duplicate
  header card removed on repairs routes, big Profile/Log out row off
  phone repairs pages (still in Menu/bottom nav/desktop).
- Booking 4 pages, same guest + account (shared BookingWizard):
  Ano ang sira? -> Picture ng sira -> Sino ka? (account autofill) ->
  Check muna -> Send booking, no checkbox, no preferred date,
  submissionKey stable in sessionStorage until success.
- Guest track: quote breakdown, Approve/Reject, slot booking, claim
  OTP — all with confirm sheets via the guest endpoints.
- Taglish step labels: Sino gagawa?, Ano nakita mo?, Magkano?,
  Hintay kay customer, Kailan gagawin?

## Verify
- Backend suite: 164/164 pass (new booking-audit-gaps tests incl.
  concurrent duplicates, guest approve/reject/slot/claim, IDOR).
- Frontend build passes. Screenshots (phone + desktop, local seeded):
  docs/screenshots-booking-audit-fix-jan1/
- Graphify: queried before edits (2,871 nodes), updated Jan 1, 2027:
  2,903 nodes / 8,458 edges / 125 communities.
- APK: FixHub-v1.3.4.apk, versionCode 26, 11,262,651 bytes,
  sha256 ccc215b9cfeccebadf74783c70a385a890786dae03552c392fddce67b08dc617,
  same signing cert as v1.3.3 (5abc1b91…), installs over previous.
  Local only — not deployed, not installed.
