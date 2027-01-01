// Simple Admin booking acceptance, English only (MJ, Jan 1, 2027):
// Pending card -> Open -> Accept -> Who will fix it? -> What did you
// find? -> How much? -> Waiting for customer -> When? One page, one
// big button, Step X of 6 progress, future steps hidden, no Taglish
// UI labels. Website only; nothing removed (details stay in More).
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");
const UI_FILES = [
  "../../frontend/src/components/repair/RepairProcessWizard.jsx",
  "../../frontend/src/components/repair/BookingWizard.jsx",
  "../../frontend/src/components/technician/AssignTechnicianPanel.jsx",
  "../../frontend/src/pages/shared/RepairWorkspacePage.jsx",
  "../../frontend/src/pages/store/TrackRepairPage.jsx",
  "../../frontend/src/pages/admin/AdminHomePage.jsx",
  "../../frontend/src/components/layout/NativeAppHeader.jsx"
];
const TAGLISH = [
  "Sino gagawa", "Ano nakita", "Magkano", "Kailan gagawin", "Hintay",
  "Hindi pa", "Ano ang sira", "Picture ng sira", "Sino ka", "Check muna",
  "Hindi kaya", "Unassigned muna", "Parts arrived na", "Kulang pa",
  "Pwede ring", "na lang kung", "Approved na", "kung gusto",
  "required kung", "Optional kung", "Kita per job"
];

test("acceptance steps use short English questions, Step X of 6", async () => {
  const wizard = await read(UI_FILES[0]);
  for (const label of [
    "Accept this booking?", "Who will fix it?", "What did you find?",
    "How much?", "Waiting for customer", "When?", "Step ${setupStep} of 6"
  ]) assert.ok(wizard.includes(label), label);
  // Future hidden: no Next/Done lines in the progress header.
  assert.ok(!wizard.includes("Next: {"), "no Next line");
  assert.ok(!wizard.includes("Done: {"), "no Done line");
});

test("no Taglish labels in booking acceptance UI", async () => {
  for (const file of UI_FILES) {
    const source = await read(file);
    for (const word of TAGLISH) {
      assert.ok(!source.includes(word), `${file} still has ${word}`);
    }
  }
});

test("pending card is simple: device, problem, customer, big Open", async () => {
  const workspace = await read(UI_FILES[3]);
  const card = workspace.slice(workspace.indexOf("function QueueCard("), workspace.indexOf("function AttachmentGallery("));
  assert.ok(card.includes('isNewBooking ? "New"'), "new pill");
  assert.ok(card.includes("min-h-[56px]"), "big Open button");
  assert.ok(card.includes(">\\n        Open\\n      </button>") || card.includes("Open"), "Open label");
  assert.ok(!card.includes("requestNumber"), "no long ID on card face");
  assert.ok(!card.includes("getRepairScheduleLabel"), "no schedule block on card face");
  assert.ok(workspace.includes("Tap Open. One step at a time."), "short pending subtitle");
  assert.ok(workspace.includes('title="Check, then Accept"'), "short accept card");
  assert.ok(workspace.includes('label: "Accept booking"'), "one accept main button");
});

test("dashboard Accept asks first, one request, then Step 2 page", async () => {
  const home = await read(UI_FILES[5]);
  // No silent one-tap accept: card button opens the confirm sheet.
  assert.ok(home.includes("onClick={() => setAcceptTarget(repair)}"), "card opens confirm sheet");
  assert.ok(home.includes('<ConfirmSheet'), "shared portal confirm sheet");
  assert.ok(home.includes('title="Accept booking?"'), "confirm sheet title");
  assert.ok(home.includes("Next: Who will fix it?"), "sheet names next step");
  assert.ok(home.includes("navigate(`/admin/repairs/${repair._id}/overview`)"), "goes to Step 2 page");
  // Atomic accept: no separate booking-confirmation request first.
  assert.ok(!home.includes("/booking-confirmation"), "single accept request");
  const workspace = await read(UI_FILES[3]);
  const accept = workspace.slice(workspace.indexOf("function handleAcceptBooking"), workspace.indexOf("function handleReopenBooking"));
  assert.ok(!accept.includes("/booking-confirmation"), "workspace single accept request");
  assert.ok(accept.includes("confirmIrreversible: true"), "confirm required");
  // New bookings count is the real pending total, not the 3 shown.
  assert.ok(home.includes("value: pendingTotal"), "true pending count");
  assert.ok(home.includes("See all {pendingTotal} new bookings"), "see-all link");
});
