import test from "node:test";
import assert from "node:assert/strict";
import { assertRepairTransition } from "../src/controllers/repairController.js";

test("terminal repairs cannot be cancelled or resurrected", () => {
  assert.throws(
    () => assertRepairTransition({ previousStatus: "completed", nextStatus: "cancelled", role: "admin", note: "x" }),
    /already completed/
  );
  assert.throws(
    () => assertRepairTransition({ previousStatus: "cancelled", nextStatus: "in_progress", role: "customer", note: "x" }),
    /already cancelled/
  );
});

test("admin reopen needs a note; normal flow is untouched", () => {
  assert.throws(
    () => assertRepairTransition({ previousStatus: "completed", nextStatus: "in_progress", role: "admin", note: "" }),
    /note/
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
