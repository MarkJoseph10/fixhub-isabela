// Locked repair process (Jan 1, 2027): no skipping, no basta undo,
// wizard states, irreversible confirmation, reason/Admin reopen audit,
// customer submit/quote/payment locks, technician/archive/chat preserved,
// and IDOR checks.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import { readFile } from "node:fs/promises";
import test from "node:test";

process.env.NODE_ENV = "test";
const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("pure: state machine, wizard, payment locks", async () => {
  const svc = await import("../src/services/repairProcessService.js");
  const repair = { status: "quoted", quote: { status: "pending_customer", approvedAmount: 1500, paymentStatus: "unpaid" } };
  const process = svc.buildRepairProcess(repair, "customer");
  assert.equal(process.steps.length, 16);
  assert.deepEqual(process.steps.map((step) => step.key), ["pending", "open", "accept", "assign", "diagnosis", "quote", "waiting", "schedule", "start", "finish", "submit", "approve", "payment", "claim", "complete", "archive"]);
  assert.deepEqual(process.steps.map((step) => step.state), [
    "completed", "completed", "completed", "completed", "completed", "completed", "current",
    "locked", "locked", "locked", "locked", "locked", "locked", "locked", "locked", "locked"
  ]);
  assert.equal(process.currentStep, "waiting");
  assert.equal(process.steps[7].viewable, false);
  assert.equal(process.locks.quoteEditLocked, true);
  assert.equal(process.locks.quoteDecisionLocked, false);
  assert.equal(process.locks.scheduleLocked, true);
  assert.equal(process.locks.paymentLocked, true);
  assert.deepEqual(process.history, []);

  assert.throws(() => svc.assertRepairStatusTransition({
    repair: { status: "pending" }, previousStatus: "pending", nextStatus: "quoted", role: "admin", confirmIrreversible: true
  }), /Quote step/);
  assert.throws(() => svc.assertRepairStatusTransition({
    repair: { status: "approved" }, previousStatus: "approved", nextStatus: "reviewing", role: "admin", confirmIrreversible: true
  }), /reason/i);
  assert.doesNotThrow(() => svc.assertRepairStatusTransition({
    repair: { status: "approved", quote: { paymentStatus: "unpaid" } },
    previousStatus: "approved", nextStatus: "reviewing", role: "admin", reason: "Wrong part quoted", confirmIrreversible: true
  }));
  assert.throws(() => svc.validatePaymentTransition({
    repair: { status: "ready_for_pickup", quote: { paymentStatus: "paid", approvedAmount: 100 } },
    paymentStatus: "unpaid", reason: "undo", confirmIrreversible: true
  }), /locked/i);
  assert.throws(() => svc.validatePaymentTransition({
    repair: { status: "ready_for_pickup", quote: { paymentStatus: "unpaid", approvedAmount: 100 } },
    paymentStatus: "waived", confirmIrreversible: true
  }), /reason/i);
});

test("source: wizard, locks, archives/chat/logout/one-line preserved", async () => {
  const wizard = await read("../../frontend/src/components/repair/RepairProcessWizard.jsx");
  // Progress display (MJ): indicator shows completed/current/upcoming
  // minimized; future steps are not pages, completed is a minimized
  // summary, and no lock display anywhere in the wizard.
  assert.match(wizard, /completed.*current.*upcoming/s);
  assert.match(wizard, /DISPLAY_STATE.*locked: "upcoming"/);
  // Jan 1, 2027: future hidden, no Next/Done lines; Step X of 6.
  assert.doesNotMatch(wizard, /Done: \{|Next: \{/);
  assert.match(wizard, /Step \$\{setupStep\} of 6/);
  assert.match(wizard, /What did you find\?/);
  assert.doesNotMatch(wizard, /\bLock\b|Locked step|Server locked|View locked/);
  const workspace = await read("../../frontend/src/pages/shared/RepairWorkspacePage.jsx");
  assert.doesNotMatch(workspace, /RepairProcessWizard[^>]*role="admin"/); // MJ: no Admin step guide
  assert.match(workspace, /RepairProcessWizard repair=\{selectedRepair\} role="customer"/);
  assert.match(workspace, /BookingWizard/);
  const bookingWizard = await read("../../frontend/src/components/repair/BookingWizard.jsx");
  assert.match(bookingWizard, /submissionKey/);
  assert.match(workspace, /claim code appears here after payment is settled/);
  assert.match(workspace, /Process history/);
  // Future steps/pages hidden on the main page, current actions only.
  assert.match(workspace, /visibleAdminTabs/);
  assert.match(workspace, /isFutureAdminTab/);
  assert.match(workspace, /seqIn\("quote", "waiting", "payment"\)/);
  assert.match(workspace, /sequential-main-action/);
  assert.match(workspace, /Open booking/);
  assert.doesNotMatch(workspace, /Locked process actions|Quote editing locked|Schedule locked|Payment locked|Diagnosis editing locked|Claim code locked/);
  assert.doesNotMatch(workspace, /Hard status override/);
  const tech = await read("../../frontend/src/pages/technician/TechnicianPages.jsx");
  assert.match(tech, /RepairProcessWizard/);
  assert.doesNotMatch(tech, /\bLock\b|locked until/);
  const track = await read("../../frontend/src/pages/store/TrackRepairPage.jsx");
  assert.match(track, /Repair progress/);
  assert.match(track, /"upcoming"/);
  assert.doesNotMatch(track, /\bLock\b|Locked step/);
  assert.doesNotMatch(tech, /\["ready_for_pickup", "Ready for pickup"\]/);
});

async function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => { const { port } = server.address(); server.close(() => resolve(port)); });
  });
}

test("HTTP: locked happy path, bypass blocks, reopen audit, IDOR", async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: `pg-mem://locked-process-${port}`,
      CLIENT_URL: "http://localhost:5173",
      ADMIN_NAME: "Locked Admin",
      ADMIN_EMAIL: "locked-admin@example.com",
      ADMIN_PASSWORD: "AdminPass123",
      SEED_SAMPLE_DATA: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let log = "";
  child.stdout.on("data", (chunk) => { log += chunk; });
  child.stderr.on("data", (chunk) => { log += chunk; });
  const req = async (method, route, { token, body } = {}) => {
    const res = await fetch(`${base}${route}`, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: res.status, json, text };
  };

  try {
    let healthy = false;
    for (let i = 0; i < 60 && !healthy; i += 1) {
      try { healthy = (await req("GET", "/health")).json?.status === "ok"; } catch { /* boot */ }
      if (!healthy) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.equal(healthy, true, log);

    const admin = (await req("POST", "/auth/login", { body: { email: "locked-admin@example.com", password: "AdminPass123" } })).json.token;
    const customer = (await req("POST", "/auth/register", { body: { firstName: "Lock", lastName: "One", contact: "lock-one@example.com", password: "Customer123", birthDate: "2000-01-15", gender: "prefer_not_to_say" } })).json.token;
    const other = (await req("POST", "/auth/register", { body: { firstName: "Lock", lastName: "Two", contact: "lock-two@example.com", password: "Customer123", birthDate: "2000-01-15", gender: "prefer_not_to_say" } })).json.token;
    assert.ok(admin && customer && other);

    const bookingBody = {
      contactNumber: "09173333333",
      deviceType: "phone",
      brand: "Infinix",
      model: "Smart 8",
      issueDescription: "Battery replacement",
      serviceLabel: "Phone battery replacement",
      submissionKey: "locked-submit-1"
    };
    const booking = await req("POST", "/repairs", { token: customer, body: bookingBody });
    assert.ok([200, 201].includes(booking.status), booking.text);
    const repairId = booking.json.repairRequest._id;
    const duplicate = await req("POST", "/repairs", { token: customer, body: bookingBody });
    assert.equal(duplicate.json.repairRequest._id, repairId, "same submissionKey returns same locked booking");
    // Progress truth: customer waits at Open until Admin opens it.
    assert.equal(booking.json.repairRequest.process.currentStep, "open");
    assert.equal(booking.json.repairRequest.process.steps[3].state, "locked");

    // IDOR + role walls.
    assert.equal((await req("GET", `/repairs/${repairId}`, { token: other })).status, 403);
    assert.equal((await req("PATCH", `/repairs/${repairId}/quote/respond`, { token: other, body: { decision: "approve", confirmIrreversible: true } })).status, 403);
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: other, body: { status: "cancelled", reason: "x", confirmIrreversible: true } })).status, 403);
    assert.equal((await req("PATCH", `/repairs/${repairId}/costing`, { token: customer, body: { totalPaid: 1 } })).status, 403);
    assert.equal((await req("PATCH", `/repairs/${repairId}/booking-confirmation`, { token: customer, body: { depositStatus: "received", depositAmount: 100, confirmIrreversible: true } })).status, 403);

    // No skip from Submitted; quote/schedule/payment locked.
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: admin, body: { status: "in_progress", summary: "skip", confirmIrreversible: true } })).status, 409);
    assert.equal((await req("PATCH", `/repairs/${repairId}/quote`, { token: admin, body: { laborFee: 100, confirmIrreversible: true } })).status, 409);
    assert.equal((await req("PATCH", `/repairs/${repairId}/schedule`, { token: admin, body: { scheduledAt: new Date(Date.now() + 86400000).toISOString() } })).status, 409);
    assert.equal((await req("PATCH", `/repairs/${repairId}/finalize`, { token: admin, body: { paymentStatus: "paid", paymentMethod: "cash", confirmIrreversible: true } })).status, 409);
    assert.equal((await req("PATCH", `/repairs/${repairId}/warranty`, { token: admin, body: { durationDays: 30 } })).status, 409);

    // Deposit received locks amount; cannot erase back to none.
    assert.equal((await req("PATCH", `/repairs/${repairId}/booking-confirmation`, { token: admin, body: { depositStatus: "received", depositAmount: 200 } })).status, 400);
    assert.equal((await req("PATCH", `/repairs/${repairId}/booking-confirmation`, { token: admin, body: { depositStatus: "received", depositAmount: 200, confirmIrreversible: true } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${repairId}/booking-confirmation`, { token: admin, body: { depositStatus: "none", reason: "undo", confirmIrreversible: true } })).status, 409);

    // Accept -> Assign -> Diagnosis -> Quote. No step can be skipped.
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: admin, body: { status: "reviewing", note: "Checking unit." } })).status, 400, "accept confirmation required");
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: admin, body: { status: "reviewing", note: "Checking unit.", summary: "Accept booking", confirmIrreversible: true } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${repairId}/quote`, { token: admin, body: { laborFee: 500, confirmIrreversible: true } })).status, 409, "quote blocked before assign/diagnosis");
    assert.equal((await req("POST", `/technicians/repairs/${repairId}/assign`, { token: admin, body: { assigneeType: "admin", confirmIrreversible: true } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${repairId}/quote`, { token: admin, body: { laborFee: 500, confirmIrreversible: true } })).status, 409, "quote blocked before diagnosis");
    assert.equal((await req("PATCH", `/repairs/${repairId}/finalize`, { token: admin, body: { technicianNotes: "Battery health failed diagnosis." } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${repairId}/quote`, { token: admin, body: { laborFee: 500, partsFee: 1000, paymentStatus: "paid", confirmIrreversible: true } })).status, 409);
    const quoted = await req("PATCH", `/repairs/${repairId}/quote`, { token: admin, body: { laborFee: 500, partsFee: 1000, otherFee: 0, confirmIrreversible: true } });
    assert.equal(quoted.status, 200, quoted.text);
    assert.equal(quoted.json.repairRequest.process.currentStep, "waiting");
    assert.equal((await req("PATCH", `/repairs/${repairId}/quote`, { token: admin, body: { laborFee: 1, confirmIrreversible: true } })).status, 409, "quote edit locked while customer decision pending");
    assert.equal((await req("PATCH", `/repairs/${repairId}/quote/respond`, { token: admin, body: { decision: "approve", confirmIrreversible: true } })).status, 403, "Admin cannot approve own quote");
    assert.equal((await req("PATCH", `/repairs/${repairId}/quote/respond`, { token: customer, body: { decision: "approve" } })).status, 400, "confirmation summary required");
    const approved = await req("PATCH", `/repairs/${repairId}/quote/respond`, { token: customer, body: { decision: "approve", confirmIrreversible: true } });
    assert.equal(approved.status, 200, approved.text);
    assert.equal((await req("PATCH", `/repairs/${repairId}/quote/respond`, { token: customer, body: { decision: "reject", note: "undo", confirmIrreversible: true } })).status, 409, "quote decision once-only");

    // Schedule slot booking locks; repair start needs confirmation.
    const startAt = new Date(Date.now() + 2 * 86400000);
    const endAt = new Date(startAt.getTime() + 3600000);
    const slotRes = await req("POST", `/repairs/${repairId}/slots`, { token: admin, body: { label: "Morning", startAt: startAt.toISOString(), endAt: endAt.toISOString(), status: "available" } });
    assert.equal(slotRes.status, 200, slotRes.text);
    const slotId = slotRes.json.repairRequest.availableSlots.at(-1)._id;
    assert.equal((await req("PATCH", `/repairs/${repairId}/slots/${slotId}/book`, { token: customer, body: {} })).status, 400);
    const scheduled = await req("PATCH", `/repairs/${repairId}/slots/${slotId}/book`, { token: customer, body: { confirmIrreversible: true } });
    assert.equal(scheduled.status, 200, scheduled.text);
    assert.equal(scheduled.json.repairRequest.status, "scheduled");
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: admin, body: { status: "in_progress", summary: "Start" } })).status, 400);
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: admin, body: { status: "in_progress", summary: "Start repair", confirmIrreversible: true } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: customer, body: { status: "cancelled", reason: "cancel", confirmIrreversible: true } })).status, 409, "customer cannot cancel after repair starts");

    // Finish -> Submit -> Approve -> Payment. Direct Ready is blocked.
    assert.equal((await req("PATCH", `/repairs/${repairId}/finalize`, { token: admin, body: { technicianNotes: "Battery replaced.", finalSummary: "Battery replaced and tested." } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${repairId}/finalize`, { token: admin, body: { status: "completed", finalSummary: "Done", confirmIrreversible: true } })).status, 409);
    assert.equal((await req("PATCH", `/repairs/${repairId}/finalize`, { token: admin, body: { status: "ready_for_pickup", finalSummary: "Battery replaced and tested.", confirmIrreversible: true } })).status, 409);
    const submitted = await req("PATCH", `/repairs/${repairId}/finalize`, { token: admin, body: { status: "for_approval", finalSummary: "Battery replaced and tested.", confirmIrreversible: true } });
    assert.equal(submitted.status, 200, submitted.text);
    assert.equal(submitted.json.repairRequest.process.currentStep, "approve");
    const ready = await req("POST", `/technicians/repairs/${repairId}/final-approval`, { token: admin, body: { action: "approve", amountCollected: 1500, paymentMethod: "cash", confirmIrreversible: true } });
    assert.equal(ready.status, 200, ready.text);
    assert.equal(ready.json.repairRequest.process.currentStep, "payment");
    assert.notEqual(ready.json.repairRequest.quote.paymentStatus, "paid", "approve does not settle payment");

    // Claim code hidden/blocked before payment; warranty window opens at Ready.
    const custReady = await req("GET", `/repairs/${repairId}`, { token: customer });
    assert.equal(custReady.json.repairRequest.claim.otp, "");
    assert.equal((await req("PATCH", `/repairs/${repairId}/claim`, { token: admin, body: { otp: "123456", confirmIrreversible: true } })).status, 409);
    assert.equal((await req("PATCH", `/repairs/${repairId}/warranty`, { token: admin, body: { durationDays: 30, note: "Service warranty" } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${repairId}/finalize`, { token: admin, body: { paymentStatus: "paid", paymentMethod: "gcash", confirmIrreversible: true } })).status, 400, "non-cash reference required");
    const paid = await req("PATCH", `/repairs/${repairId}/finalize`, { token: admin, body: { paymentStatus: "paid", paymentMethod: "cash", confirmIrreversible: true } });
    assert.equal(paid.status, 200, paid.text);
    assert.equal((await req("PATCH", `/repairs/${repairId}/finalize`, { token: admin, body: { paymentStatus: "unpaid", reason: "undo", confirmIrreversible: true } })).status, 409, "paid cannot undo");
    assert.equal((await req("PATCH", `/repairs/${repairId}/costing`, { token: admin, body: { totalPaid: 1 } })).status, 409, "costing totalPaid locked after settlement");

    const custPaid = await req("GET", `/repairs/${repairId}`, { token: customer });
    assert.ok(custPaid.json.repairRequest.claim.otp, "claim code unlocks after paid");
    assert.equal((await req("PATCH", `/repairs/${repairId}/claim`, { token: other, body: { otp: custPaid.json.repairRequest.claim.otp, confirmIrreversible: true } })).status, 403);
    const claimed = await req("PATCH", `/repairs/${repairId}/claim`, { token: admin, body: { otp: custPaid.json.repairRequest.claim.otp, confirmIrreversible: true } });
    assert.equal(claimed.status, 200, claimed.text);
    assert.equal(claimed.json.repairRequest.status, "completed");
    assert.ok(claimed.json.repairRequest.process.history.some((entry) => entry.action === "pickup_completed"));

    // Archive read-only; Admin reopen requires reason + confirmation and audits.
    assert.equal((await req("PATCH", `/repairs/${repairId}/public-info`, { token: admin, body: { publicNote: "edit archive" } })).status, 409);
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: admin, body: { status: "in_progress", confirmIrreversible: true } })).status, 400);
    const reopened = await req("PATCH", `/repairs/${repairId}/status`, { token: admin, body: { status: "in_progress", reason: "Warranty comeback", summary: "Warranty comeback", confirmIrreversible: true } });
    assert.equal(reopened.status, 200, reopened.text);
    assert.ok(reopened.json.repairRequest.process.history.some((entry) => entry.action === "repair_process_reopened" && entry.reason === "Warranty comeback"));
    assert.ok(reopened.json.repairRequest.auditTrail.some((entry) => entry.action === "repair_process_reopened"));

    // Cancel requires reason + confirmation; cancelled archive can Admin-reopen.
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: admin, body: { status: "cancelled", confirmIrreversible: true } })).status, 400);
    const cancelled = await req("PATCH", `/repairs/${repairId}/status`, { token: admin, body: { status: "cancelled", reason: "Customer agreed to cancel after refund handling", confirmIrreversible: true } });
    // Payment was paid, so cancel is blocked until refund/settlement path.
    assert.equal(cancelled.status, 409, cancelled.text);

    // Chat still opens for owner; other customer cannot.
    const opened = await req("POST", "/conversations", { token: customer, body: { repairRequestId: repairId } });
    assert.equal(opened.status, 200, opened.text);
    assert.equal((await req("GET", `/conversations/${opened.json.conversation._id}`, { token: other })).status, 403);
  } finally {
    child.kill("SIGTERM");
  }
});
