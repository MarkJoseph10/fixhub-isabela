// Technician assignment Phase 1 + technician-only clean design (Jan 1, 2027):
// admin create/invite, skills/availability/cap, assign Me/Technician/
// Unassigned, accept/decline/reassign, assigned-only IDOR + chat,
// status/proof, admin final approval, commission/payout, deactivate,
// customer sees technician name only, contact hidden by default.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import { readFile } from "node:fs/promises";
import test from "node:test";

process.env.NODE_ENV = "test";
const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");

test("pure: commission math, cap/off eligibility, privacy serializer", async () => {
  const svc = await import("../src/services/technicianService.js");
  assert.deepEqual(
    svc.computeCommission({ amountCollected: 2000, partsCost: 500, commissionType: "percent", commissionValue: 40 }),
    { amountCollected: 2000, partsCost: 500, netAmount: 1500, technicianShare: 600, fixhubShare: 900, commissionType: "percent", commissionValue: 40 }
  );
  assert.equal(svc.computeCommission({ amountCollected: 1000, partsCost: 200, commissionType: "fixed", commissionValue: 300 }).technicianShare, 300);
  assert.equal(svc.computeCommission({ amountCollected: 500, partsCost: 900, commissionType: "percent", commissionValue: 50 }).netAmount, 0);
  const tech = { role: "technician", name: "Tech One", email: "t@example.com", phone: "09170000000",
    technicianProfile: { skills: ["Phone battery"], availability: "available", maxActiveJobs: 2, commissionType: "percent", commissionValue: 40, isActive: true } };
  assert.equal(svc.assignmentEligibility(tech, 2).ok, false);
  assert.match(svc.assignmentEligibility(tech, 2).reason, /Full/);
  assert.equal(svc.assignmentEligibility({ ...tech, technicianProfile: { ...tech.technicianProfile, availability: "off" } }, 0).ok, false);
  const pub = svc.serializeTechnician(tech, { activeJobs: 1 });
  assert.equal(pub.email, ""); assert.equal(pub.phone, "");
  assert.equal(svc.serializeTechnician(tech, { activeJobs: 1, adminView: true }).email, "t@example.com");
});

test("technician-only clean design + role walls in source", async () => {
  const css = await read("../../frontend/src/index.css");
  for (const token of ["#F6F7F9", "#0F2340", "#0B9484", "#B98A1C", "fx-rolebar-technician", "fx-rolebar-admin", "fx-clean-scope"]) {
    assert.ok(css.includes(token), token);
  }
  const app = await read("../../frontend/src/App.jsx");
  for (const route of ['path="/technician"', 'path="/technician/earnings"', 'path="/admin/technicians"', 'path="/technician/messages/:conversationId"', "technicianOnly"]) {
    assert.ok(app.includes(route), route);
  }
  const techPages = await read("../../frontend/src/pages/technician/TechnicianPages.jsx");
  assert.match(techPages, /Accept job/); assert.match(techPages, /Decline/);
  assert.doesNotMatch(techPages, /Assign technician \(Admin only\)/);
  const panel = await read("../../frontend/src/components/technician/AssignTechnicianPanel.jsx");
  assert.match(panel, /Me \(Admin\)/); assert.match(panel, /Unassigned/);
  assert.match(panel, /Approve for pickup/);
});

async function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => { const { port } = server.address(); server.close(() => resolve(port)); });
  });
}

test("HTTP: invite, assign, decline, reassign, IDOR, chat, approval, payout, deactivate", async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: { ...process.env, NODE_ENV: "test", PORT: String(port),
      DATABASE_URL: "pg-mem://technician-test", JWT_SECRET: "technician-test-secret",
      CLIENT_URL: "http://localhost:5173", ADMIN_NAME: "Tech Admin",
      ADMIN_EMAIL: "tech-admin@example.com", ADMIN_PASSWORD: "AdminPass123", SEED_SAMPLE_DATA: "" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let log = ""; child.stdout.on("data", (c) => { log += c; }); child.stderr.on("data", (c) => { log += c; });
  const req = async (method, route, { token, body } = {}) => {
    const res = await fetch(`${base}${route}`, { method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text(); let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: res.status, json, text };
  };
  try {
    let healthy = false;
    for (let i = 0; i < 60 && !healthy; i += 1) {
      try { healthy = (await req("GET", "/health")).json?.status === "ok"; } catch { /* boot */ }
      if (!healthy) await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(healthy, true, log);
    const admin = (await req("POST", "/auth/login", { body: { email: "tech-admin@example.com", password: "AdminPass123" } })).json.token;
    const customer = (await req("POST", "/auth/register", { body: { firstName: "Cust", lastName: "One", contact: "cust-tech@example.com", password: "Customer123", birthDate: "2000-01-15", gender: "prefer_not_to_say" } })).json.token;
    assert.ok(admin && customer);

    // Customer cannot create technicians or assign.
    assert.equal((await req("POST", "/technicians/admin", { token: customer, body: { name: "X", email: "x@example.com" } })).status, 403);

    // Invite tech A (40% commission, cap 1), create tech B with password.
    const invite = await req("POST", "/technicians/admin", { token: admin, body: {
      name: "Tech Alpha", email: "alpha@example.com", phone: "09171111111",
      skills: ["Phone battery"], maxActiveJobs: 1, commissionType: "percent", commissionValue: 40 } });
    assert.equal(invite.status, 201, invite.text);
    assert.ok(invite.json.inviteToken);
    assert.equal((await req("POST", "/technicians/invite/accept", { body: { token: invite.json.inviteToken, password: "TechPass123" } })).status, 200);
    // Invite is single-use.
    assert.equal((await req("POST", "/technicians/invite/accept", { body: { token: invite.json.inviteToken, password: "TechPass123" } })).status, 400);
    const techB = await req("POST", "/technicians/admin", { token: admin, body: {
      name: "Tech Beta", email: "beta@example.com", skills: ["Phone screen / LCD"],
      commissionType: "fixed", commissionValue: 300, password: "TechPass123" } });
    assert.equal(techB.status, 201, techB.text);
    const alpha = (await req("POST", "/auth/login", { body: { email: "alpha@example.com", password: "TechPass123" } })).json;
    const beta = (await req("POST", "/auth/login", { body: { email: "beta@example.com", password: "TechPass123" } })).json;
    assert.equal(alpha.user.role, "technician");
    assert.equal(JSON.stringify(alpha).includes("inviteTokenHash"), false);

    // Availability: alpha available, beta stays off -> cannot assign beta.
    assert.equal((await req("PATCH", "/technicians/me/availability", { token: alpha.token, body: { availability: "available" } })).status, 200);

    // Customer booking (no technician required).
    const booking = await req("POST", "/repairs", { token: customer, body: {
      contactNumber: "09172222222", deviceType: "phone", brand: "Infinix", model: "Smart 8",
      issueDescription: "Battery drains fast", serviceLabel: "Phone battery replacement" } });
    assert.ok([200, 201].includes(booking.status), booking.text);
    const repairId = booking.json.repairRequest._id;

    // Assign is blocked before Admin Accept, then Off technician blocked.
    const betaId = techB.json.technician._id;
    assert.equal((await req("POST", `/technicians/repairs/${repairId}/assign`, { token: admin, body: { assigneeType: "technician", technicianId: invite.json.technician._id } })).status, 409);
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: admin, body: { status: "reviewing", summary: "Accept booking", confirmIrreversible: true } })).status, 200);
    const offAssign = await req("POST", `/technicians/repairs/${repairId}/assign`, { token: admin, body: { assigneeType: "technician", technicianId: betaId } });
    assert.equal(offAssign.status, 400, offAssign.text);
    const alphaId = invite.json.technician._id;
    const assigned = await req("POST", `/technicians/repairs/${repairId}/assign`, { token: admin, body: {
      assigneeType: "technician", technicianId: alphaId, responseDeadlineHours: 12 } });
    assert.equal(assigned.status, 200, assigned.text);
    assert.equal(assigned.json.repairRequest.assignment.technician.name, "Tech Alpha");

    // Customer sees technician name, never email/phone/commission.
    const custView = await req("GET", `/repairs/${repairId}`, { token: customer });
    assert.equal(custView.json.repairRequest.assignment.technician.name, "Tech Alpha");
    assert.equal(JSON.stringify(custView.json).includes("alpha@example.com"), false);
    assert.equal(JSON.stringify(custView.json).includes("09171111111"), false);

    // IDOR: beta cannot see/respond/chat; alpha sees job, contact hidden.
    assert.equal((await req("GET", `/repairs/${repairId}`, { token: beta.token })).status, 403);
    assert.equal((await req("POST", `/technicians/repairs/${repairId}/respond`, { token: beta.token, body: { action: "accept" } })).status, 404);
    const alphaView = await req("GET", `/repairs/${repairId}`, { token: alpha.token });
    assert.equal(alphaView.status, 200, alphaView.text);
    assert.equal(alphaView.json.repairRequest.contactNumber, "");
    assert.equal(JSON.stringify(alphaView.json).includes("09172222222"), false);

    // Decline returns to Unassigned; customer never sees decline.
    assert.equal((await req("POST", `/technicians/repairs/${repairId}/respond`, { token: alpha.token, body: { action: "decline", reason: "Busy today" } })).status, 200);
    const afterDecline = await req("GET", `/repairs/${repairId}`, { token: customer });
    assert.equal(afterDecline.json.repairRequest.assignment.assigneeType, "unassigned");
    assert.equal(JSON.stringify(afterDecline.json).includes("Busy today"), false);
    assert.equal((await req("GET", `/repairs/${repairId}`, { token: alpha.token })).status, 403);

    // Reassign alpha, accept, cap blocks a second job.
    await req("POST", `/technicians/repairs/${repairId}/assign`, { token: admin, body: { assigneeType: "technician", technicianId: alphaId } });
    assert.equal((await req("POST", `/technicians/repairs/${repairId}/respond`, { token: alpha.token, body: { action: "accept" } })).status, 200);
    const booking2 = await req("POST", "/repairs", { token: customer, body: {
      contactNumber: "09172222222", deviceType: "phone", brand: "Infinix", model: "Smart 8",
      issueDescription: "Screen cracked", serviceLabel: "Phone LCD / screen replacement" } });
    const repair2Id = booking2.json.repairRequest._id;
    assert.equal((await req("PATCH", `/repairs/${repair2Id}/status`, { token: admin, body: { status: "reviewing", summary: "Accept booking", confirmIrreversible: true } })).status, 200);
    const capAssign = await req("POST", `/technicians/repairs/${repair2Id}/assign`, { token: admin, body: { assigneeType: "technician", technicianId: alphaId } });
    assert.equal(capAssign.status, 400, capAssign.text);
    // Me (Admin) and Unassigned always work.
    assert.equal((await req("POST", `/technicians/repairs/${repair2Id}/assign`, { token: admin, body: { assigneeType: "admin" } })).status, 200);
    // Changing a saved assignment needs reason + confirmation (gap 7).
    assert.equal((await req("POST", `/technicians/repairs/${repair2Id}/assign`, { token: admin, body: { assigneeType: "unassigned" } })).status, 400);
    assert.equal((await req("POST", `/technicians/repairs/${repair2Id}/assign`, { token: admin, body: { assigneeType: "unassigned", reason: "Admin busy, queue muna", confirmIrreversible: true } })).status, 200);

    // Chat: customer opens thread, alpha (assignee) can read/reply, beta cannot.
    const opened = await req("POST", "/conversations", { token: customer, body: { repairRequestId: repairId } });
    assert.equal(opened.status, 200, opened.text);
    const convId = opened.json.conversation._id;
    // Reassign sync: thread technician follows current assignee.
    await req("POST", `/technicians/repairs/${repairId}/assign`, { token: admin, body: { assigneeType: "technician", technicianId: alphaId } });
    await req("POST", `/technicians/repairs/${repairId}/respond`, { token: alpha.token, body: { action: "accept" } });
    assert.equal((await req("GET", `/conversations/${convId}`, { token: alpha.token })).status, 200);
    assert.equal((await req("GET", `/conversations/${convId}`, { token: beta.token })).status, 403);
    const alphaInbox = await req("GET", "/conversations", { token: alpha.token });
    assert.ok(alphaInbox.json.conversations.every((c) => c.technician?._id === alphaId));

    // Locked process: accept does not skip review/quote/customer approval.
    const acceptedView = await req("GET", `/repairs/${repairId}`, { token: admin });
    assert.equal(acceptedView.json.repairRequest.status, "reviewing");
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: alpha.token, body: { status: "waiting_parts" } })).status, 409);
    assert.equal((await req("PATCH", `/repairs/${repairId}/quote`, { token: admin, body: { laborFee: 500, partsFee: 1500, otherFee: 0, confirmIrreversible: true } })).status, 409, "diagnosis before quote");
    assert.equal((await req("PATCH", `/repairs/${repairId}/finalize`, { token: admin, body: { technicianNotes: "Battery diagnosis confirmed." } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${repairId}/quote`, { token: admin, body: { laborFee: 500, partsFee: 1500, otherFee: 0, confirmIrreversible: true } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${repairId}/quote/respond`, { token: customer, body: { decision: "approve", confirmIrreversible: true } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: alpha.token, body: { status: "in_progress", note: "Repair started.", summary: "Quote approved.", confirmIrreversible: true } })).status, 409, "schedule before start");
    assert.equal((await req("PATCH", `/repairs/${repairId}/schedule`, { token: admin, body: { scheduledAt: new Date(Date.now() + 86400000).toISOString(), confirmIrreversible: true } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: alpha.token, body: { status: "in_progress", note: "Repair started.", summary: "Schedule confirmed.", confirmIrreversible: true } })).status, 200);
    // Status: tech can pause work, cannot complete/cancel/ready.
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: alpha.token, body: { status: "waiting_parts" } })).status, 200);
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: alpha.token, body: { status: "completed" } })).status, 409);
    assert.equal((await req("PATCH", `/repairs/${repairId}/status`, { token: alpha.token, body: { status: "ready_for_pickup", summary: "Done", confirmIrreversible: true } })).status, 409);

    // Submit for approval -> not completed; admin send back, resubmit, approve.
    const submitted = await req("POST", `/technicians/repairs/${repairId}/submit-for-approval`, { token: alpha.token, body: { workNotes: "Battery replaced and tested.", confirmIrreversible: true } });
    assert.equal(submitted.status, 200, submitted.text);
    assert.equal(submitted.json.repairRequest.status, "for_approval");
    assert.equal((await req("POST", `/technicians/repairs/${repairId}/final-approval`, { token: alpha.token, body: { action: "approve", amountCollected: 2000 } })).status, 403);
    assert.equal((await req("POST", `/technicians/repairs/${repairId}/final-approval`, { token: admin, body: { action: "send_back", note: "Add proof photo." } })).status, 200);
    await req("POST", `/technicians/repairs/${repairId}/submit-for-approval`, { token: alpha.token, body: { workNotes: "Battery replaced, tested, proof added.", confirmIrreversible: true } });
    const approved = await req("POST", `/technicians/repairs/${repairId}/final-approval`, { token: admin, body: { action: "approve", amountCollected: 2000, partsCost: 500, paymentMethod: "cash", confirmIrreversible: true } });
    assert.equal(approved.status, 200, approved.text);
    assert.equal(approved.json.repairRequest.status, "ready_for_pickup");
    assert.equal(approved.json.repairRequest.quote.paymentStatus, "pending", "approve opens payment, does not settle it");
    assert.equal(approved.json.repairRequest.finalApproval.technicianShare, 600);
    assert.equal(approved.json.repairRequest.finalApproval.fixhubShare, 900);
    assert.equal(approved.json.repairRequest.finalApproval.payoutStatus, "unpaid");
    assert.ok(approved.json.repairRequest.auditTrail.some((e) => e.action.includes("approved")));

    // Earnings + payout.
    const dash = await req("GET", "/technicians/me", { token: alpha.token });
    assert.equal(dash.json.earnings.unpaid, 600);
    assert.equal((await req("POST", `/technicians/repairs/${repairId}/payout`, { token: admin, body: { reference: "GCash test", confirmIrreversible: true } })).status, 200);
    // Claim stays hidden until Admin settles Payment after Approve.
    const custBeforePay = await req("GET", `/repairs/${repairId}`, { token: customer });
    assert.equal(custBeforePay.json.repairRequest.claim.otp, "");
    assert.equal((await req("PATCH", `/repairs/${repairId}/finalize`, { token: admin, body: { paymentStatus: "paid", paymentMethod: "cash", confirmIrreversible: true } })).status, 200);
    const custReady = await req("GET", `/repairs/${repairId}`, { token: customer });
    assert.ok(custReady.json.repairRequest.claim.otp);
    const claimed = await req("PATCH", `/repairs/${repairId}/claim`, { token: admin, body: { otp: custReady.json.repairRequest.claim.otp, confirmIrreversible: true } });
    assert.equal(claimed.status, 200, claimed.text);
    assert.equal(claimed.json.repairRequest.status, "completed");
    const dash2 = await req("GET", "/technicians/me", { token: alpha.token });
    assert.equal(dash2.json.earnings.paid, 600);

    // Deactivate beta: session dies.
    assert.equal((await req("POST", `/technicians/admin/${betaId}/deactivate`, { token: admin, body: { reason: "Test" } })).status, 200);
    assert.ok([401, 403].includes((await req("GET", "/technicians/me", { token: beta.token })).status));
  } finally {
    child.kill("SIGTERM");
  }
});
