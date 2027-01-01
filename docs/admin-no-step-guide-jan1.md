# Admin step guide removed — Jan 1, 2027 (website deploy)

MJ: "alisin Admin step guide." Website only: no APK build, no
version bump, no install. Latest/minimum stay 1.3.4, download
APK/hash unchanged.

## Change

- Removed the Admin step/progress guide display
  (`RepairProcessWizard role="admin"`: Step X of 6, progress bar,
  step question) from the Admin repair detail page.
- This also fixes the duplicate "Who will fix it?" heading: the
  assign panel heading is now the only one on that page.
- Kept: sequential one-page/one-button Admin flow (current step
  page only, sticky main button, future steps hidden, More tools),
  all backend process locks/protections, and the customer and
  technician progress guides unchanged.
- Also deployed in the same website delta: the local enhance/audit
  fixes (dashboard Accept confirm sheet + atomic accept, true new
  bookings count, English leftovers) from
  `docs/enhance-audit-jan1.md`.

## Verify

- Graphify queried before edits (2,919 nodes / 8,471 edges / 126
  communities). Updated after edits Jan 1, 2027 (counts in the
  deploy report).
- Backend: `npm test` 170/170 pass (new
  `backend/test/admin-no-step-guide.test.js`; two older tests now
  assert no Admin guide, customer/technician guides kept).
- Frontend: `npm run build --workspace frontend` success.
- Not done: APK build/version bump, install, real-phone test.
  Munder QA still pending (host unreachable).
