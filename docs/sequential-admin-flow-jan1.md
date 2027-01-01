# Sequential Admin flow — Jan 1, 2027 (v1.3.3 local)

MJ approved this flow and explicitly authorized local edit/test despite
risk. No feature was removed. This build is local only: not deployed,
not pushed, and the APK was not installed.

## Sequence

Pending -> Open -> Accept -> Assign -> Diagnosis -> Quote -> Waiting ->
Schedule -> Start -> Finish -> Submit -> Approve -> Payment -> Claim ->
Complete -> Archive.

- Pending list main action is **Open booking**. Accept happens only on the
  opened booking, with a confirmation summary.
- Assign opens only after Accept. Me (Admin) or Unassigned completes the
  step when saved; a technician must accept before Diagnosis opens. A
  technician decline requires a reason and returns the job to Assign.
- The assigned-technician summary is hidden after Assign. Assignment is
  shown only inside the minimized Completed summary; reassignment is a
  minimized **Change technician** correction with reason/audit where
  required.
- Diagnosis must be saved before Quote. Waiting locks schedule, start,
  payment, and claim until the customer decides once.
- Schedule must be confirmed before Start. Finish summary opens Submit;
  direct Ready-for-pickup is blocked. Submit opens Admin Approve.
- Approve records the money split/earnings but does not settle payment.
  Payment must be paid or waived, with confirmation and the existing
  reference/reason rules, before Claim unlocks. Paid/waived cannot be
  undone in place.
- Claim-code release completes the booking and moves it to Archive.
  Archive is read-only; reopen/cancel/correction paths require Admin,
  reason, confirmation, and audit/process history.

## One current screen

Admin, customer, and technician detail views show:

- progress for all 16 steps as minimized completed/current/upcoming chips;
- one current-step screen;
- completed steps in one minimized expandable summary;
- future steps as progress labels only, with no future forms/screens;
- one sticky main button above the mobile bottom navigation (portaled to
  `document.body` so page-slide transforms cannot trap it at page bottom);
- chat, call, media, history/audit, correction, dispute, deposit,
  customer confirmation, costing/warranty/photos/tracking/templates, and
  earnings/payout preserved in their current-step or minimized-tool place.

Customer detail hides the booking hero/form, archive tabs, and list aside;
Back to bookings returns to the list. Technician view hides the assigned
summary, keeps Accept/decline, Start, Finish/Submit, chat, availability,
and earnings, and still cannot assign anyone. Public tracking renders the
same 16-step server process.

## Verification

- Graphify queried before edits. Updated after edits on 2027-01-01:
  2,871 nodes, 8,369 edges, 125 communities.
- Backend: `npm test` — 162 tests, 162 pass, 0 fail. Includes the new
  `backend/test/sequential-admin-flow.test.js` derivation/source checks and
  updated locked-process, technician-assignment, Phase 3, archive/logout,
  and assigned-summary-hidden tests.
- Frontend: `npm run build --workspace frontend` — success.
- Screenshots: `docs/screenshots-sequential-admin-jan1/` — 20 local
  mock-data phone/desktop screenshots across Admin, customer, and
  technician views, visually checked.

## APK (local only)

- File: `FixHub-v1.3.3.apk`
- Also copied to `backend/public/downloads/fixhub-release.apk`.
- Version: 1.3.3, versionCode 25.
- Size: 11,258,370 bytes.
- SHA-256: `ac511709b6375e6313d2e05ab15fe8e87281879fafd372f87d7257f6d1e9b406`
- zipalign verification: successful.
- Signing certificate SHA-256:
  `5abc1b91e3bed5786056fb21964fa1f8196f9d3d59cc1b1d1ab492c6f5f91ce1`
  — unchanged from FixHub-v1.3.1.apk, so it installs over the previous
  build without uninstall when MJ later approves deploy/install.
- Permanent-hosting copy: 18 regenerated
  `backend/public/downloads/apk-parts/part-*.b64` files; reassembled bytes
  match the APK by size and SHA-256. Download metadata is derived from
  those parts by the backend, so size/hash stay exact.
- Real-phone install/update was not tested because MJ said local only,
  huwag deploy/install.
