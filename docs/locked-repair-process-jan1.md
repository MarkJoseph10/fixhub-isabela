# FixHub locked repair process — Jan 1, 2027

Local only. Not deployed. APK not installed.

## Rule

Bawal mag-skip ng step. Bawal basta i-undo ang booking/Admin actions.
The server state machine is the source of truth; the wizard only shows
what the server allows.

## Steps

1. Submitted (`pending`) — booking details and issue lock after submit.
2. Review / diagnosis (`reviewing`) — Admin checks the unit and prepares the quote.
3. Quote approval (`quoted`) — customer approves or rejects once.
   Rejected quote goes to the Cancelled archive (`rejected`).
4. Schedule (`approved`, `scheduled`) — slots/schedule open only after quote approval.
5. Repair (`in_progress`, `waiting_parts`, `for_approval`) — technician/Admin work,
   pause for parts, technician submit, Admin final approval or send-back.
6. Payment / pickup (`ready_for_pickup`) — payment paid/waived first,
   then claim-code release.
7. Completed archive (`completed`) — read-only.

Cancelled is a closed archive branch.

## Locks

- Customer submit uses a client `submissionKey`; replaying the same submit
  returns the same locked booking instead of creating a duplicate.
- Quote edit only in Review. Sending the quote locks it.
- Customer quote decision only while quoted, once only, with confirmation
  summary. Reject requires a reason. Admin cannot approve their own quote.
- Schedule/slots only after quote approval. Booked schedule changes need
  Admin reason.
- Diagnosis/findings only in Review/Repair. Parts/inventory only after
  quote approval through Repair.
- Payment only at Ready for pickup. Paid/waived are terminal and cannot be
  undone in place. Non-cash paid requires a reference. Waived requires reason.
- Claim code is hidden/blocked until payment is paid/waived. Completion is
  payment settlement + claim-code verification, never a direct status jump.
- Warranty window only at Ready. Completed warranty claim status moves only
  through claimed/approved/rejected/resolved with a note.
- Attachments are locked by category/step. Earlier media stays viewable.
- Assignment locks at final approval, Ready, and archives. Reassigning an
  accepted job requires a reason.
- Technician accept does not change repair status and does not skip
  review/quote/customer approval/schedule.
- Technician can start only after quote approval, pause/resume for parts,
  and submit for Admin approval only during Repair.
- Admin final approval opens Payment / pickup. It does not skip payment or
  claim code. Earnings/payout records are preserved; paid payout locks.
- Booking confirmation/deposit: no-show/cancelled-by-customer and
  received/refunded deposit require reason/confirmation where applicable.
  Received deposit can only move to refunded, not erased.
- Archives are read-only. Admin reopen/cancel/corrections require reason,
  confirmation summary, audit trail, and append-only process history.

## Wizard

Admin Overview, customer repair detail, technician job, and public tracking
show completed/current/locked/closed steps from the server `process` payload.
Completed/current steps can be viewed back with a read-only summary.
Future locked steps are disabled and explain why. Back-view editing stays
locked; corrections use the Admin reopen/cancel path.

Chat, Pending/Completed/Cancelled archives, visible Profile/Log out,
technician flow, and one-line/hybrid button design are preserved.

## Verification

- Full backend suite: 156 pass, 0 fail.
- Final targeted locked/version/archive/chat/design suite: 47 pass, 0 fail.
- Screenshots: `docs/screenshots-locked-process-jan1/` (Admin phone/desktop,
  customer quote phone, technician job phone).
- APK: `FixHub-v1.3.0.apk`, versionName 1.3.0, versionCode 22,
  11,254,272 bytes, SHA-256
  `1e5741f3d1379407244be659502d45d77a2ffaf757d57b4e6df0b3c01f408329`.
- Root APK, `backend/public/downloads/fixhub-release.apk`, and reassembled
  18 `apk-parts` match by size and SHA-256. zipalign OK.
- Signing certificate SHA-256 unchanged:
  `5abc1b91e3bed5786056fb21964fa1f8196f9d3d59cc1b1d1ab492c6f5f91ce1`.
- Graphify queried before edits and updated after edits:
  2027-01-01 11:07:13 +0000, 2,853 nodes, 8,332 edges, 123 communities.
- Local only: not deployed, not installed, not pushed.
