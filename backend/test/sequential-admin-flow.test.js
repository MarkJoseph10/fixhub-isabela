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
    [{ status: "pending" }, "accept"],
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
      assert.equal(process.currentStep, expected, `${repair.status} ${role}`);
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
    "Open booking", "Current screen only", "sequential-main-action",
    "Main action", "acceptConfirm", "scheduleConfirm", "submitConfirm",
    "seqIn(\"quote\", \"waiting\", \"payment\")",
    "seqIn(\"diagnosis\", \"finish\", \"submit\")",
    "Back to bookings", "Process history"
  ]) assert.ok(workspace.includes(token), token);
  assert.doesNotMatch(workspace, /Technician assigned summary/);
  assert.doesNotMatch(workspace, /is handling your repair/);

  const wizard = await read("../../frontend/src/components/repair/RepairProcessWizard.jsx");
  for (const token of ORDER) assert.ok(wizard.includes(`"${token}"`), token);
  assert.match(wizard, /Future steps stay hidden/);
  assert.match(wizard, /Completed: \{completedSteps/);
  assert.match(wizard, /overflow-x-auto/);

  const panel = await read("../../frontend/src/components/technician/AssignTechnicianPanel.jsx");
  assert.doesNotMatch(panel, /Technician assigned summary/);
  for (const token of ["Change technician", "assignConfirm", "Admin final approval", "Earnings split (Admin)", "Mark technician payout paid"]) {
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
