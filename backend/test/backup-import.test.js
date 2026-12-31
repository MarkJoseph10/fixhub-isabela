import assert from "node:assert/strict";
import test from "node:test";

// Create-missing-only backup import (Dec 31, 2026): existing records are
// skipped, never overwritten; ids/account links/secrets are stripped.
test("planBackupImport creates only missing records and strips ids/secrets", async () => {
  const ops = await import("../src/services/repairOpsService.js");
  const backup = ops.buildJsonBackup({
    repairs: [
      { _id: "old1", customer: "user-old", requestNumber: "RPR-1", status: "completed", contactNumber: "09171234567", claimOtp: "987654" },
      { _id: "old2", requestNumber: "RPR-2", status: "pending", contactNumber: "09170000000" }
    ],
    inventory: [
      { _id: "p1", name: "LCD", variant: "with frame", stock: 1, cost: 450 },
      { _id: "p2", name: "Battery", variant: "", stock: 2, cost: 300 }
    ],
    estimateRates: [
      { _id: "r1", serviceKey: "lcd", deviceType: "phone", minPrice: 900, maxPrice: 1400 },
      { _id: "r2", serviceKey: "battery", deviceType: "phone", minPrice: 500, maxPrice: 800 }
    ]
  }, new Date("2026-12-31T00:00:00.000Z"));

  const { report, create } = ops.planBackupImport(backup, {
    requestNumbers: ["RPR-1"],
    partKeys: ["lcd|with frame"],
    rateKeys: [ops.estimateRateKey({ serviceKey: "lcd", deviceType: "phone" })]
  });

  assert.equal(report.valid, true, report.errors.join("; "));
  assert.deepEqual(report.wouldSkipExisting, { repairs: 1, inventory: 1, estimateRates: 1 });
  assert.equal(create.repairs.length, 1);
  assert.equal(create.repairs[0].requestNumber, "RPR-2");
  assert.equal(create.inventory.length, 1);
  assert.equal(create.inventory[0].name, "Battery");
  assert.equal(create.estimateRates.length, 1);
  assert.equal(create.estimateRates[0].serviceKey, "battery");
  const serialized = JSON.stringify(create);
  assert.equal(serialized.includes("987654"), false, "pickup code stripped");
  assert.equal(serialized.includes("old2"), false, "old ids stripped");
  assert.equal(serialized.includes("user-old"), false, "account link stripped");

  const invalid = ops.planBackupImport({ format: "other", version: 1 }, {});
  assert.equal(invalid.report.valid, false);
  assert.deepEqual(invalid.create, { repairs: [], inventory: [], estimateRates: [] });
});
