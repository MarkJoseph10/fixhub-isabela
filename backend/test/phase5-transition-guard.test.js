import test from "node:test";
import assert from "node:assert/strict";
import { assertRepairTransition } from "../src/controllers/repairController.js";

test("terminal repairs cannot be cancelled or resurrected", () => {
  assert.throws(
    () => assertRepairTransition({ previousStatus: "completed", nextStatus: "cancelled", role: "admin", note: "x" }),
    /Locked process: Completed/
  );
  assert.throws(
    () => assertRepairTransition({ previousStatus: "cancelled", nextStatus: "in_progress", role: "customer", note: "x" }),
    /Locked process: Cancelled/
  );
});

test("locked process blocks skipping and direct completion", () => {
  assert.throws(
    () => assertRepairTransition({ previousStatus: "pending", nextStatus: "in_progress", role: "admin", note: "skip", confirmIrreversible: true }),
    /locked|skip/i
  );
  assert.throws(
    () => assertRepairTransition({ previousStatus: "ready_for_pickup", nextStatus: "completed", role: "admin", note: "done", confirmIrreversible: true }),
    /payment|claim/i
  );
  assert.throws(
    () => assertRepairTransition({ previousStatus: "in_progress", nextStatus: "cancelled", role: "customer", note: "cancel", confirmIrreversible: true }),
    /chat|Admin/i
  );
});

test("admin reopen needs a note; normal flow is untouched", () => {
  assert.throws(
    () => assertRepairTransition({ previousStatus: "completed", nextStatus: "in_progress", role: "admin", note: "" }),
    /reason/
  );
  assert.doesNotThrow(() =>
    assertRepairTransition({ previousStatus: "completed", nextStatus: "in_progress", role: "admin", note: "warranty return" })
  );
  assert.doesNotThrow(() =>
    assertRepairTransition({ previousStatus: "pending", nextStatus: "reviewing", role: "admin", note: "" })
  );
  assert.doesNotThrow(() =>
    assertRepairTransition({ previousStatus: "completed", nextStatus: "completed", role: "admin", note: "" })
  );
});
