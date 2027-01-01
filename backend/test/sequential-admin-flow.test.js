// Sequential Admin flow (MJ, Jan 1, 2027): Pending -> Open -> Accept
// -> Assign (assigned summary hidden) -> Diagnosis -> Quote -> Waiting
// -> Schedule -> Start -> Finish -> Submit -> Approve -> Payment ->
// Claim -> Complete -> Archive. One current screen, one sticky main
// button, progress shows all steps, future hidden, completed
// minimized, decisions confirm/no-undo, correction reason + audit.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");
const ORDER = ["pending", "open", "accept", "assign", "diagnosis", "quote", "waiting", "schedule", "start", "finish", "submit", "approve", "payment", "claim", "complete", "archive"];

test("pure: every sequential step derives in order for each role", async () => {
  const svc = await import("../src/services/repairProcessService.js");
  const cases = [
    [{ status: "pending" }, { admin: "pending", customer: "open", technician: "open" }],
    [{ status: "pending", adminOpenedAt: new Date().toISOString() }, "accept"],
    [{ status: "reviewing", assignment: { assigneeType: "unassigned" } }, "assign"],
    [{ status: "reviewing", assignment: { assigneeType: "technician", responseStatus: "pending" } }, "assign"],
    [{ status: "reviewing", assignment: { assigneeType: "admin" } }, "diagnosis"],
    [{ status: "reviewing", assignment: { assigneeType: "admin" }, technicianNotes: "LCD failed" }, "quote"],
    [{ status: "quoted", quote: { status: "pending_customer" } }, "waiting"],
    [{ status: "approved", quote: { status: "approved" } }, "schedule"],
    [{ status: "scheduled", scheduledAt: new Date().toISOString() }, "start"],
    [{ status: "in_progress" }, "finish"],
    [{ status: "waiting_parts", finalSummary: "Done" }, "submit"],
    [{ status: "for_approval", finalApproval: { status: "pending" } }, "approve"],
    [{ status: "ready_for_pickup", quote: { paymentStatus: "pending" } }, "payment"],
    [{ status: "ready_for_pickup", quote: { paymentStatus: "paid" } }, "claim"],
    [{ status: "completed", quote: { paymentStatus: "paid" } }, "archive"],
    [{ status: "rejected" }, "archive"],
    [{ status: "cancelled" }, "archive"]
  ];
  for (const [repair, expected] of cases) {
    for (const role of ["admin", "customer", "technician"]) {
      const process = svc.buildRepairProcess(repair, role);
      assert.deepEqual(process.steps.map((step) => step.key), ORDER);
      assert.equal(process.currentStep, typeof expected === "string" ? expected : expected[role], `${repair.status} ${role}`);
      assert.equal(process.sequential, true);
      assert.ok(process.nextAction, `${repair.status} ${role} next action`);
      const future = process.steps.slice(process.currentStepIndex + 1);
      assert.ok(future.every((step) => step.viewable === false || step.key === "archive"), "future screens hidden");
    }
  }
  // No skipping the new gates.
  assert.throws(() => svc.assertRepairStatusTransition({
    repair: { status: "approved" }, previousStatus: "approved", nextStatus: "in_progress", role: "admin", confirmIrreversible: true
  }), /schedule/i);
  assert.throws(() => svc.assertRepairStatusTransition({
    repair: { status: "in_progress", finalSummary: "Done" }, previousStatus: "in_progress", nextStatus: "ready_for_pickup", role: "admin", confirmIrreversible: true
  }), /submit|approval/i);
  assert.throws(() => svc.assertRepairProcessAction({ status: "pending" }, "assignment_manage"), /after Admin accepts/i);
  assert.throws(() => svc.assertRepairProcessAction({ status: "reviewing", assignment: { assigneeType: "unassigned" } }, "diagnosis_edit"), /assign/i);
});

test("source: one current screen, sticky main, hidden assigned summary, roles", async () => {
  const workspace = await read("../../frontend/src/pages/shared/RepairWorkspacePage.jsx");
  for (const token of [
    "Open booking", "sequential-main-action", "ConfirmSheet",
    "seqIn(\"quote\", \"waiting\", \"payment\")",
    "Back to list", "More", "moreView"
  ]) assert.ok(workspace.includes(token), token);
  // One page per step: no confirm checkboxes, no scroll-only sticky
  // shortcuts, no jargon sections below the step (audit gaps 10/12).
  assert.doesNotMatch(workspace, /type="checkbox"/);
  assert.doesNotMatch(workspace, /Review quote decision|Message customer about quote|Current screen only|Minimized tools|Pending queue/);
  assert.doesNotMatch(workspace, /Technician assigned summary/);
  assert.doesNotMatch(workspace, /is handling your repair/);

  const wizard = await read("../../frontend/src/components/repair/RepairProcessWizard.jsx");
  for (const token of ORDER) assert.ok(wizard.includes(`"${token}"`), token);
  // Jan 1, 2027 simple acceptance: Step X of 6 for setup, future
  // hidden (no Next/Done lines), short English questions.
  assert.match(wizard, /Step \$\{setupStep\} of 6/);
  assert.doesNotMatch(wizard, /Done: \{|Next: \{/);
  assert.match(wizard, /Who will fix it\?/);

  const panel = await read("../../frontend/src/components/technician/AssignTechnicianPanel.jsx");
  assert.doesNotMatch(panel, /Technician assigned summary/);
  for (const token of ["Change technician", "ConfirmSheet", "Admin final approval", "Earnings split (Admin)", "Mark technician payout paid"]) {
    assert.ok(panel.includes(token), token);
  }

  const tech = await read("../../frontend/src/pages/technician/TechnicianPages.jsx");
  assert.doesNotMatch(tech, /Technician assigned summary/);
  for (const token of ["Open job", "Accept assignment", "Start repair", "Submit finished work", "sequential-main-action", "Main action"]) {
    assert.ok(tech.includes(token), token);
  }
  assert.doesNotMatch(tech, /AssignTechnicianPanel/);

  const track = await read("../../frontend/src/pages/store/TrackRepairPage.jsx");
  assert.match(track, /Repair progress/);
});
