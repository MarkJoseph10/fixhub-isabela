# FixHub enhance + audit loop — Jan 1, 2027 (website local only)

MJ: maganda na. Enhance, audit, Munder QA test, small problem = enhance
again. Local edit/test only: no APK, no deploy, no install, no push.
Nothing removed.

## Audit findings (small problems) and fixes

1. Dashboard Accept was a silent one-tap shortcut: it skipped the
   Step 1 confirm sheet and fired two requests (booking-confirmation,
   then status). If the second failed, the booking stayed
   half-accepted. Fix: card Accept now opens the shared ConfirmSheet
   ("Accept booking? Accept {unit} from {customer}? Next: Who will
   fix it?" [Back] [Accept booking]), then goes straight to the
   Step 2 of 6 "Who will fix it?" page. View details / Message /
   Call stay on the card.
2. Accept was not atomic anywhere (dashboard + workspace page both
   did two PATCHes). Fix: backend pending -> reviewing now sets
   bookingConfirmationStatus "confirmed" + confirmedAt + adminOpenedAt
   in the same save. Frontend Accept = one request. The
   booking-confirmation endpoint stays for More tools.
3. "New bookings" count capped at 3 (it counted only the 3 cards
   shown). Fix: real pending total in the heading and tile, plus a
   "See all N new bookings" link when more than 3.
4. English leftovers in the booking flow: BookingWizard "Pwede ring
   skip." / "check na lang kung tama", guest track "Approved na." /
   "kung gusto mo ipa-revise" / "required kung Reject" / "Optional
   kung Approve", dashboard "Kita per job". All short English now.
   Facebook caption templates stay Taglish on purpose (message
   content, not UI).
5. Screenshot loop caught one more: the first confirm sheet version
   rendered off-viewport (fixed inside a transformed ancestor).
   Replaced with the existing portal ConfirmSheet; re-shot and
   visually verified on phone.

Update Jan 1, 2027 (MJ go-ahead, website deploy): Admin step guide
removed, which also fixes the duplicate "Who will fix it?" heading.
See docs/admin-no-step-guide-jan1.md.

## Verify

- Graphify queried before edits (2,915 nodes). Updated after edits
  Jan 1, 2027: 2,919 nodes / 8,471 edges / 126 communities.
- Backend: `npm test` 168/168 pass (was 167; new dashboard-accept
  regression test; atomic-accept assertion added to booking-audit
  HTTP test; Taglish word list extended).
- Frontend: `npm run build --workspace frontend` success.
- Click test + screenshots (local in-memory backend, 4 seeded guest
  bookings, test admin): docs/screenshots-enhance-audit-jan1/
  01 dashboard phone "NEW BOOKINGS (4)", 02 confirm sheet visible,
  03 Step 2 of 6 Who will fix it? after confirm, 04 dashboard
  desktop count 3 after one accept. Visually checked.

## Munder QA

Dispatch attempted, host NOT verified reachable: Syncthing hub was
restarted (hub-ok) but no peer connection since Dec 30, 2026;
tailnet tunnel probes to Lenovo/PC returned no real service reply,
SSH tunnel closed. QA brief written to the synced folder
(AgentData/reports/2027-01-01/fixhub-qa-brief-enhance-jan1.md) so it
syncs when a host comes online. No receipt, no QA output yet — do
not treat Munder QA as done. When PC/Lenovo is online: dispatch via
mj-dispatch.py to mj-qa with that brief, verify report STATUS line.

## Not done

APK build, install, real-phone test. Website deploy approved by MJ
Jan 1, 2027 with the Admin step-guide removal; installed app stays
v1.3.4.
