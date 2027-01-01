# Simple Admin booking acceptance, English only — Jan 1, 2027 (website deploy)

MJ: nahihirapan sa pagtanggap ng booking. FixHub UI is English only.
MJ approved website-only deploy Jan 1, 2027: no APK build, no version bump,
no install. Latest/minimum stay 1.3.4, download APK/hash unchanged.
Nothing removed; secondary tools stay behind More / Filter.

## Flow (one page, one big button, future hidden)

Pending card -> Open -> Step 1 of 6 Accept this booking? ->
2 Who will fix it? (Me / Technician / Decide later) ->
3 What did you find? -> 4 How much? -> 5 Waiting for customer ->
6 When? -> Confirm. Later steps keep the Step X of 16 count.

- Pending card face: device, New/status pill, problem, customer,
  one big Open button. Long ID, phone, schedule, flags moved to the
  opened job. Subtitle: "Tap Open. One step at a time."
- Progress header: Step X of 6 + bar + short English question.
  Next/Done lines removed (future hidden).
- Accept face: customer name + contact, unit + problem, photo.
  Alternate contact, service method, serial, color, accessories stay
  in More details.
- Diagnosis: write box first. Proof uploads moved to
  More -> Pictures / videos for Admin (still on Finish/Submit pages).
- Short main buttons: Accept booking / Save / Save / Send quote /
  (waiting: no main button, chat only) / Confirm.
- All Taglish UI labels replaced with short English, including the
  customer booking wizard (What is broken? / Photo of the problem /
  Who are you? / Check first) and guest tracking (How much? / When?).
  Kept on purpose: Facebook caption templates and the chat quick
  reply, which are message content, not UI labels.

Sample first: `docs/admin-accept-simple-jan1/sample.html`, screenshots
`00-sample-phone/desktop.png`. Then implemented in the real website.

## Verify

- Graphify queried before edits (2,903 nodes). Updated after edits
  Jan 1, 2027: 2,915 nodes / 8,465 edges / 129 communities.
- Backend: `npm test` 167/167 pass (new
  `backend/test/admin-accept-simple-english.test.js`; 5 older tests
  updated to the new short English labels/design).
- Frontend: `npm run build --workspace frontend` success.
- Screenshots: `docs/screenshots-admin-accept-simple-jan1/` — sample
  phone/desktop + real local seeded site, phone 390px (pending,
  accept, assign, diagnosis, quote, waiting, schedule) and desktop
  1280px (pending, accept), visually checked.
- Not done: APK build/version bump, install, real-phone test. Installed
  app keeps v1.3.4; website gets the simple English flow.
