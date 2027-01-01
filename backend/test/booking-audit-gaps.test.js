// Booking acceptance audit gaps 1-9, backend parts (Jan 1, 2027):
// guest-token quote/slot/claim, duplicate race + PH normalization +
// content dedupe, past schedule, zero/free quote, assign-change
// reason, saved-diagnosis quote gate + edit history, progress truth.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import test from "node:test";

process.env.NODE_ENV = "test";

async function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => { const { port } = server.address(); server.close(() => resolve(port)); });
  });
}

test("HTTP: guest actions, dedupe race, schedule/quote/assign/diagnosis/progress guards", async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: `pg-mem://booking-audit-gaps-${port}`,
      JWT_SECRET: "booking-audit-gaps-secret",
      CLIENT_URL: "http://localhost:5173",
      ADMIN_NAME: "Audit Admin",
      ADMIN_EMAIL: "audit-admin@example.com",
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

    const admin = (await req("POST", "/auth/login", { body: { email: "audit-admin@example.com", password: "AdminPass123" } })).json.token;
    const customer = (await req("POST", "/auth/register", { body: { firstName: "Audit", lastName: "One", contact: "audit-one@example.com", password: "Customer123", birthDate: "2000-01-15", gender: "prefer_not_to_say" } })).json.token;
    const other = (await req("POST", "/auth/register", { body: { firstName: "Audit", lastName: "Two", contact: "audit-two@example.com", password: "Customer123", birthDate: "2000-01-15", gender: "prefer_not_to_say" } })).json.token;
    assert.ok(admin && customer && other);

    const adminIdFor = async (requestNumber) => {
      const list = await req("GET", `/repairs?q=${encodeURIComponent(requestNumber)}`, { token: admin });
      assert.equal(list.status, 200, list.text);
      assert.equal(list.json.total, 1, `exactly one booking for ${requestNumber}`);
      return list.json.repairRequests[0]._id;
    };
    const driveToQuote = async (repairId, { laborFee = 500, partsFee = 1000 } = {}) => {
      const accepted = await req("PATCH", `/repairs/${repairId}/status`, { token: admin, body: { status: "reviewing", summary: "Accept booking", confirmIrreversible: true } });
      assert.equal(accepted.status, 200, accepted.text);
      // Atomic accept: one request confirms the booking too (no
      // half-accepted state from a failed second request).
      assert.equal(accepted.json.repairRequest.bookingConfirmationStatus, "confirmed");
      assert.ok(accepted.json.repairRequest.confirmedAt);
      assert.equal((await req("POST", `/technicians/repairs/${repairId}/assign`, { token: admin, body: { assigneeType: "admin", confirmIrreversible: true } })).status, 200);
      assert.equal((await req("PATCH", `/repairs/${repairId}/finalize`, { token: admin, body: { technicianNotes: "Diagnosis saved." } })).status, 200);
      const quoted = await req("PATCH", `/repairs/${repairId}/quote`, { token: admin, body: { laborFee, partsFee, otherFee: 0, confirmIrreversible: true } });
      assert.equal(quoted.status, 200, quoted.text);
      return quoted;
    };

    // Gap 2/3: 5 concurrent guest submits, same key = 1 booking;
    // +63 replay of the same key returns the same booking.
    const guestBody = {
      name: "Guest Juan",
      contactNumber: "09171112222",
      deviceType: "phone",
      brand: "Infinix",
      model: "Smart 8",
      issueDescription: "Battery drains fast",
      serviceLabel: "Phone battery replacement",
      submissionKey: "audit-guest-key-1"
    };
    const guestConcurrent = await Promise.all(
      Array.from({ length: 5 }, () => req("POST", "/repairs/public", { body: guestBody }))
    );
    for (const res of guestConcurrent) assert.equal(res.status, 201, res.text);
    const guestRequestNumber = guestConcurrent[0].json.requestNumber;
    assert.ok(guestConcurrent.every((res) => res.json.requestNumber === guestRequestNumber), "concurrent guest submits create one booking");
    const guestToken = guestConcurrent[0].json.guestToken;
    assert.ok(guestToken);
    const guestReplay63 = await req("POST", "/repairs/public", {
      body: { ...guestBody, contactNumber: "+639171112222" }
    });
    assert.equal(guestReplay63.json.requestNumber, guestRequestNumber, "+63 vs 09 same key dedupes");
    const guestId = await adminIdFor(guestRequestNumber);

    // Gap 4: no submissionKey, identical content dedupes; different
    // issue is a different booking.
    const contentBody = {
      name: "Guest Maria",
      contactNumber: "639182223333",
      deviceType: "phone",
      brand: "Samsung",
      model: "A15",
      issueDescription: "Cracked screen"
    };
    const contentFirst = await req("POST", "/repairs/public", { body: contentBody });
    const contentReplay = await req("POST", "/repairs/public", {
      body: { ...contentBody, contactNumber: "09182223333" }
    });
    assert.equal(contentFirst.status, 201, contentFirst.text);
    assert.equal(contentReplay.json.requestNumber, contentFirst.json.requestNumber, "no-key identical content returns existing");
    const contentDifferent = await req("POST", "/repairs/public", {
      body: { ...contentBody, issueDescription: "No power" }
    });
    assert.notEqual(contentDifferent.json.requestNumber, contentFirst.json.requestNumber, "different issue is not deduped");
    const rejectGuestId = await adminIdFor(contentFirst.json.requestNumber);
    const rejectGuestToken = contentFirst.json.guestToken;

    // Gap 2: 5 concurrent account submits, same key = 1 booking.
    const accountBody = {
      contactNumber: "+639193334444",
      deviceType: "laptop",
      brand: "Lenovo",
      model: "IdeaPad",
      issueDescription: "Keyboard keys dead",
      submissionKey: "audit-account-key-1"
    };
    const accountConcurrent = await Promise.all(
      Array.from({ length: 5 }, () => req("POST", "/repairs", { token: customer, body: accountBody }))
    );
    for (const res of accountConcurrent) assert.equal(res.status, 201, res.text);
    const accountId = accountConcurrent[0].json.repairRequest._id;
    assert.ok(accountConcurrent.every((res) => res.json.repairRequest._id === accountId), "concurrent account submits create one booking");
    assert.equal(accountConcurrent[0].json.repairRequest.contactNumber, "09193334444", "contact stored normalized");
    const accountContent = { ...accountBody, submissionKey: undefined, issueDescription: "Fan very noisy" };
    const accountContentFirst = await req("POST", "/repairs", { token: customer, body: accountContent });
    const accountContentReplay = await req("POST", "/repairs", { token: customer, body: accountContent });
    assert.equal(accountContentReplay.json.repairRequest._id, accountContentFirst.json.repairRequest._id, "account no-key content dedupes");

    // IDOR basics stay closed.
    assert.equal((await req("GET", `/repairs/${accountId}`, { token: other })).status, 403);

    // Gap 9: progress truth before/after Admin opens.
    const custPending = await req("GET", `/repairs/${accountId}`, { token: customer });
    assert.equal(custPending.json.repairRequest.process.currentStep, "open");
    assert.deepEqual(
      custPending.json.repairRequest.process.steps.slice(0, 3).map((step) => step.state),
      ["completed", "current", "locked"]
    );
    const adminList = await req("GET", `/repairs?q=${encodeURIComponent(custPending.json.repairRequest.requestNumber)}`, { token: admin });
    assert.equal(adminList.json.repairRequests[0].process.currentStep, "pending", "admin list does not open the booking");
    const adminOpened = await req("GET", `/repairs/${accountId}`, { token: admin });
    assert.equal(adminOpened.json.repairRequest.process.currentStep, "accept");
    assert.deepEqual(
      adminOpened.json.repairRequest.process.steps.slice(0, 3).map((step) => step.state),
      ["completed", "completed", "current"]
    );
    assert.ok(adminOpened.json.repairRequest.adminOpenedAt);
    const custOpened = await req("GET", `/repairs/${accountId}`, { token: customer });
    assert.equal(custOpened.json.repairRequest.process.currentStep, "accept");

    // Gap 1: guest token on an account booking is 403; account token
    // and tampered token on guest endpoints are 401.
    const accountTrack = await req("POST", "/repairs/track", {
      body: { requestNumber: custPending.json.repairRequest.requestNumber, contactNumber: "09193334444" }
    });
    assert.equal(accountTrack.status, 200, accountTrack.text);
    assert.equal((await req("PATCH", "/repairs/guest/quote/respond", {
      token: accountTrack.json.guestToken,
      body: { decision: "approve", confirmIrreversible: true }
    })).status, 403, "guest token cannot act on account booking");
    assert.equal((await req("PATCH", "/repairs/guest/quote/respond", {
      token: customer,
      body: { decision: "approve", confirmIrreversible: true }
    })).status, 401, "account token is not a guest token");
    assert.equal((await req("PATCH", "/repairs/guest/quote/respond", {
      token: `${guestToken.slice(0, -2)}xx`,
      body: { decision: "approve", confirmIrreversible: true }
    })).status, 401, "tampered guest token rejected");

    // Gaps 7/8/6/5 on the account booking.
    assert.equal((await req("PATCH", `/repairs/${accountId}/status`, { token: admin, body: { status: "reviewing", summary: "Accept booking", confirmIrreversible: true } })).status, 200);
    assert.equal((await req("POST", `/technicians/repairs/${accountId}/assign`, { token: admin, body: { assigneeType: "admin" } })).status, 200, "first assign needs no reason");
    assert.equal((await req("POST", `/technicians/repairs/${accountId}/assign`, { token: admin, body: { assigneeType: "unassigned" } })).status, 400, "assign change needs reason");
    assert.equal((await req("POST", `/technicians/repairs/${accountId}/assign`, { token: admin, body: { assigneeType: "unassigned", reason: "Queue muna" } })).status, 400, "assign change needs confirmation");
    const assignChanged = await req("POST", `/technicians/repairs/${accountId}/assign`, { token: admin, body: { assigneeType: "unassigned", reason: "Queue muna", confirmIrreversible: true } });
    assert.equal(assignChanged.status, 200, assignChanged.text);
    assert.ok(assignChanged.json.repairRequest.process.history.some(
      (entry) => entry.action === "assignment_corrected" && entry.reason === "Queue muna"
    ), "assign change recorded with reason");
    assert.equal((await req("POST", `/technicians/repairs/${accountId}/assign`, { token: admin, body: { assigneeType: "admin", reason: "Ako na gagawa", confirmIrreversible: true } })).status, 200);

    assert.equal((await req("PATCH", `/repairs/${accountId}/quote`, {
      token: admin,
      body: { laborFee: 500, technicianNotes: "Payload diagnosis", confirmIrreversible: true }
    })).status, 409, "quote payload diagnosis cannot skip Diagnosis step");
    assert.equal((await req("PATCH", `/repairs/${accountId}/finalize`, { token: admin, body: { technicianNotes: "Keyboard matrix failed." } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${accountId}/finalize`, { token: admin, body: { technicianNotes: "Keyboard ribbon loose." } })).status, 400, "diagnosis edit needs reason");
    const diagnosisEdited = await req("PATCH", `/repairs/${accountId}/finalize`, {
      token: admin,
      body: { technicianNotes: "Keyboard ribbon loose.", diagnosisEditReason: "Rechecked ribbon" }
    });
    assert.equal(diagnosisEdited.status, 200, diagnosisEdited.text);
    assert.ok(diagnosisEdited.json.repairRequest.process.history.some(
      (entry) => entry.action === "diagnosis_edited" && entry.reason === "Rechecked ribbon"
    ), "diagnosis edit history recorded");
    const custDiagnosis = await req("GET", `/repairs/${accountId}`, { token: customer });
    assert.equal(JSON.stringify(custDiagnosis.json).includes("Keyboard ribbon loose"), false, "diagnosis never leaks to customer");
    assert.equal((await req("PATCH", `/repairs/${accountId}/quote`, {
      token: admin,
      body: { laborFee: 500, technicianNotes: "Different diagnosis", confirmIrreversible: true }
    })).status, 409, "quote cannot overwrite saved diagnosis");

    assert.equal((await req("PATCH", `/repairs/${accountId}/quote`, {
      token: admin, body: { laborFee: 0, partsFee: 0, otherFee: 0, confirmIrreversible: true }
    })).status, 400, "zero quote blocked without free/warranty");
    assert.equal((await req("PATCH", `/repairs/${accountId}/quote`, {
      token: admin, body: { laborFee: 0, partsFee: 0, otherFee: 0, isFreeQuote: true, confirmIrreversible: true }
    })).status, 400, "free quote needs reason");
    assert.equal((await req("PATCH", `/repairs/${accountId}/quote`, {
      token: admin, body: { laborFee: -1, confirmIrreversible: true }
    })).status, 400, "negative fee blocked");
    const freeQuoted = await req("PATCH", `/repairs/${accountId}/quote`, {
      token: admin,
      body: { laborFee: 0, partsFee: 0, otherFee: 0, isFreeQuote: true, quoteFreeReason: "Under warranty", confirmIrreversible: true }
    });
    assert.equal(freeQuoted.status, 200, freeQuoted.text);
    assert.equal(freeQuoted.json.repairRequest.quote.total, 0);
    assert.equal(freeQuoted.json.repairRequest.quote.approvedAmount, 0);
    assert.equal(freeQuoted.json.repairRequest.quote.isFreeQuote, true);
    assert.equal(freeQuoted.json.repairRequest.quote.freeReason, "Under warranty");
    assert.equal((await req("PATCH", `/repairs/${accountId}/quote/respond`, { token: customer, body: { decision: "approve", confirmIrreversible: true } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${accountId}/schedule`, {
      token: admin,
      body: { scheduledAt: new Date(Date.now() - 86400000).toISOString(), confirmIrreversible: true }
    })).status, 400, "past direct schedule blocked");
    assert.equal((await req("PATCH", `/repairs/${accountId}/schedule`, {
      token: admin,
      body: { scheduledAt: new Date(Date.now() + 86400000).toISOString(), confirmIrreversible: true }
    })).status, 200);
    // Free quote downstream: waived payment (reason from freeReason)
    // settles, claim code unlocks, Admin claim completes.
    assert.equal((await req("PATCH", `/repairs/${accountId}/status`, { token: admin, body: { status: "in_progress", summary: "Start repair", confirmIrreversible: true } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${accountId}/finalize`, { token: admin, body: { finalSummary: "Ribbon reseated and tested." } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${accountId}/finalize`, { token: admin, body: { status: "for_approval", finalSummary: "Ribbon reseated and tested.", confirmIrreversible: true } })).status, 200);
    assert.equal((await req("POST", `/technicians/repairs/${accountId}/final-approval`, { token: admin, body: { action: "approve", amountCollected: 0, confirmIrreversible: true } })).status, 200);
    const waived = await req("PATCH", `/repairs/${accountId}/finalize`, { token: admin, body: { paymentStatus: "waived", confirmIrreversible: true } });
    assert.equal(waived.status, 200, waived.text);
    const custClaim = await req("GET", `/repairs/${accountId}`, { token: customer });
    assert.ok(custClaim.json.repairRequest.claim.otp, "free quote claim code unlocks after waived payment");
    const claimed = await req("PATCH", `/repairs/${accountId}/claim`, { token: admin, body: { otp: custClaim.json.repairRequest.claim.otp, confirmIrreversible: true } });
    assert.equal(claimed.status, 200, claimed.text);
    assert.equal(claimed.json.repairRequest.status, "completed");

    // Gap 1: guest quote approve -> track breakdown -> slot book.
    await driveToQuote(guestId);
    const guestTrack = await req("POST", "/repairs/track", {
      body: { requestNumber: guestRequestNumber, contactNumber: "+639171112222" }
    });
    assert.equal(guestTrack.status, 200, guestTrack.text);
    assert.equal(guestTrack.json.repairRequest.quote.laborFee, 500);
    assert.equal(guestTrack.json.repairRequest.quote.partsFee, 1000);
    assert.equal(guestTrack.json.repairRequest.quote.total, 1500);
    assert.deepEqual(guestTrack.json.repairRequest.availableSlots, []);
    assert.equal(JSON.stringify(guestTrack.json.repairRequest).includes("09171112222"), false, "track never leaks contact");
    assert.equal("claim" in guestTrack.json.repairRequest, false, "track never leaks claim");
    assert.equal((await req("PATCH", "/repairs/guest/quote/respond", {
      token: guestToken, body: { decision: "approve" }
    })).status, 400, "guest approve needs confirmation");
    const guestApproved = await req("PATCH", "/repairs/guest/quote/respond", {
      token: guestToken,
      // Body id naming another repair is ignored; token decides.
      body: { decision: "approve", confirmIrreversible: true, id: rejectGuestId, repairId: rejectGuestId }
    });
    assert.equal(guestApproved.status, 200, guestApproved.text);
    assert.equal(guestApproved.json.repairRequest.status, "approved");
    assert.equal((await req("PATCH", "/repairs/guest/quote/respond", {
      token: guestToken, body: { decision: "reject", note: "undo", confirmIrreversible: true }
    })).status, 409, "guest quote decision once-only");

    assert.equal((await req("POST", `/repairs/${guestId}/slots`, {
      token: admin,
      body: { label: "Past", startAt: new Date(Date.now() - 86400000).toISOString(), status: "available" }
    })).status, 400, "past slot offer blocked");
    const slotStart = new Date(Date.now() + 2 * 86400000);
    const slotRes = await req("POST", `/repairs/${guestId}/slots`, {
      token: admin,
      body: { label: "Morning", startAt: slotStart.toISOString(), endAt: new Date(slotStart.getTime() + 3600000).toISOString(), status: "available" }
    });
    assert.equal(slotRes.status, 200, slotRes.text);
    const slotId = slotRes.json.repairRequest.availableSlots.at(-1)._id;
    const guestTrackSlots = await req("POST", "/repairs/track", {
      body: { requestNumber: guestRequestNumber, contactNumber: "09171112222" }
    });
    assert.equal(guestTrackSlots.json.repairRequest.availableSlots.length, 1);
    assert.equal(String(guestTrackSlots.json.repairRequest.availableSlots[0].id), String(slotId));
    assert.equal((await req("PATCH", `/repairs/guest/slots/${slotId}/book`, {
      token: guestToken, body: {}
    })).status, 400, "guest slot book needs confirmation");
    const guestBooked = await req("PATCH", `/repairs/guest/slots/${slotId}/book`, {
      token: guestToken, body: { note: "Morning po", confirmIrreversible: true }
    });
    assert.equal(guestBooked.status, 200, guestBooked.text);
    assert.equal(guestBooked.json.repairRequest.status, "scheduled");

    // Guest claim rules over HTTP: wrong code blocked at Ready+paid.
    assert.equal((await req("PATCH", `/repairs/${guestId}/status`, { token: admin, body: { status: "in_progress", summary: "Start repair", confirmIrreversible: true } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${guestId}/finalize`, { token: admin, body: { status: "for_approval", finalSummary: "Battery replaced and tested.", confirmIrreversible: true } })).status, 200);
    assert.equal((await req("POST", `/technicians/repairs/${guestId}/final-approval`, { token: admin, body: { action: "approve", amountCollected: 1500, paymentMethod: "cash", confirmIrreversible: true } })).status, 200);
    assert.equal((await req("PATCH", "/repairs/guest/claim", {
      token: guestToken, body: { otp: "000000", confirmIrreversible: true }
    })).status, 409, "guest claim blocked before payment settled");
    assert.equal((await req("PATCH", `/repairs/${guestId}/finalize`, { token: admin, body: { paymentStatus: "paid", paymentMethod: "cash", confirmIrreversible: true } })).status, 200);
    assert.equal((await req("PATCH", "/repairs/guest/claim", {
      token: guestToken, body: { otp: "000000", confirmIrreversible: true }
    })).status, 400, "guest claim wrong code blocked");

    // Gap 1: guest quote reject needs a note, then locks.
    await driveToQuote(rejectGuestId);
    assert.equal((await req("PATCH", "/repairs/guest/quote/respond", {
      token: rejectGuestToken, body: { decision: "reject", confirmIrreversible: true }
    })).status, 400, "guest reject needs note");
    const guestRejected = await req("PATCH", "/repairs/guest/quote/respond", {
      token: rejectGuestToken, body: { decision: "reject", note: "Mahal po, revise muna", confirmIrreversible: true }
    });
    assert.equal(guestRejected.status, 200, guestRejected.text);
    assert.equal(guestRejected.json.repairRequest.status, "rejected");
  } finally {
    child.kill("SIGTERM");
  }
});

test("guest claim success completes pickup with the presented code", async () => {
  process.env.DATABASE_URL = "pg-mem://booking-audit-gaps-claim";
  process.env.JWT_SECRET = "booking-audit-gaps-secret";
  const { connectDB, closeDB } = await import("../src/config/db.js");
  const { env } = await import("../src/config/env.js");
  await connectDB(env.databaseUrl);
  try {
    await import("../src/models/User.js");
    await import("../src/models/Product.js");
    const { RepairRequest } = await import("../src/models/RepairRequest.js");
    const { claimGuestRepairRequest } = await import("../src/controllers/repairController.js");
    const repair = await RepairRequest.create({
      customer: null,
      customerName: "Guest Claim",
      contactNumber: "09171112222",
      contactNormalized: "09171112222",
      device: { type: "phone", brand: "Infinix", model: "Smart 8" },
      issueDescription: "Battery replacement",
      status: "ready_for_pickup",
      quote: { status: "approved", laborFee: 0, partsFee: 0, otherFee: 0, approvedAmount: 0, isFreeQuote: true, freeReason: "Under warranty", paymentStatus: "waived" },
      claimOtp: "654321",
      claimOtpExpiresAt: new Date(Date.now() + 86400000)
    });
    const call = async (body) => {
      const result = { status: 200, json: null, error: null };
      const res = {
        status(code) { result.status = code; return this; },
        json(payload) { result.json = payload; return this; }
      };
      await claimGuestRepairRequest(
        { guestRepair: { repairId: String(repair._id) }, body },
        res,
        (error) => { result.error = error; }
      );
      return result;
    };
    const wrong = await call({ otp: "111111", confirmIrreversible: true });
    assert.equal(wrong.error?.statusCode || wrong.error?.status, 400);
    const ok = await call({ otp: "654321", confirmIrreversible: true });
    assert.equal(ok.error, null);
    assert.equal(ok.json.repairRequest.status, "completed");
    const saved = await RepairRequest.findById(repair._id);
    assert.equal(saved.status, "completed");
    assert.equal(saved.claimOtp, "", "claim code is one-time");
    assert.ok(saved.pickedUpAt);
  } finally {
    await closeDB();
  }
});
