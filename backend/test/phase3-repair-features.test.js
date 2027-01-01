// Phase 3 repair features (MJ Dec 30, 2026): tracking timeline/ETA,
// English Messenger templates, estimate calculator, parts inventory,
// job costing, warranty, before/after photos + consent, walk-in queue,
// repeat customer by phone, CSV backup. pg-mem double only, no secrets.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import test from "node:test";

process.env.NODE_ENV = "test";

test("pure helpers: templates, estimate match, costing, warranty, csv, queue privacy", async () => {
  const ops = await import("../src/services/repairOpsService.js");
  const repair = {
    requestNumber: "RPR-TEST-1",
    customerName: "Juan",
    contactNumber: "09171234567",
    device: { type: "phone", brand: "Infinix", model: "Smart 8" },
    quote: { laborFee: 300, partsFee: 700, otherFee: 0, approvedAmount: 1000, paymentStatus: "paid", paidAt: new Date() },
    partsUsed: [{ name: "LCD", quantity: 1, cost: 450 }],
    costing: { laborCharge: 300, otherCost: 50, totalPaid: 1000, paidAt: new Date() },
    warranty: { startsAt: new Date(Date.now() - 86400000), expiresAt: new Date(Date.now() + 86400000), claimStatus: "none" }
  };
  const templates = ops.buildMessengerTemplates(repair);
  assert.deepEqual(templates.map((t) => t.key), ops.MESSAGE_TEMPLATE_KEYS);
  assert.match(templates.find((t) => t.key === "quote_ready").text, /₱1,000/);
  assert.match(templates.find((t) => t.key === "received").text, /We received your/);
  assert.equal(ops.messengerUrlFromContact("juan.delacruz"), "https://m.me/juan.delacruz");
  assert.equal(ops.messengerUrlFromContact("09171234567"), "");
  assert.equal(ops.messengerUrlFromContact("https://evil.example/x"), "");

  const rates = [
    { serviceKey: "lcd", deviceType: "", issueKeyword: "", minPrice: 800, maxPrice: 1500, active: true },
    { serviceKey: "lcd", deviceType: "phone", issueKeyword: "cracked", minPrice: 900, maxPrice: 1200, active: true },
    { serviceKey: "battery", deviceType: "", issueKeyword: "", minPrice: 1, maxPrice: 2, active: false }
  ];
  assert.equal(ops.buildEstimate(rates, { serviceKey: "lcd", deviceType: "phone", issue: "cracked screen" }).minPrice, 900);
  assert.equal(ops.buildEstimate(rates, { serviceKey: "lcd", deviceType: "laptop", issue: "" }).minPrice, 800);
  const none = ops.buildEstimate(rates, { serviceKey: "battery", deviceType: "phone", issue: "" });
  assert.equal(none.hasEstimate, false);
  assert.equal(none.minPrice, null);
  assert.match(none.disclaimer, /final price/);

  const costing = ops.computeRepairCosting(repair);
  assert.equal(costing.partsCost, 450);
  assert.equal(costing.profit, 500);
  const summary = ops.summarizeCosting([repair]);
  assert.equal(summary.today.count, 1);
  assert.equal(summary.month.profit, 500);
  assert.equal(ops.warrantyStatus(repair).underWarranty, true);
  assert.equal(ops.warrantyStatus({ warranty: {} }).underWarranty, null);

  const steps = ops.buildStatusTimeline("waiting_parts");
  assert.equal(steps.find((s) => s.key === "repairing").state, "current");
  assert.equal(steps.find((s) => s.key === "received").state, "done");

  const csv = ops.toCsv(["a"], [{ a: "=2+2" }, { a: 'x,"y"' }]);
  assert.match(csv, /"'=2\+2"/);
  assert.match(csv, /"x,""y""/);

  const publicQueue = ops.serializeQueueEntryPublic({
    queueNumber: 3, status: "waiting", serviceLabel: "LCD",
    customerName: "Juan", contactNumber: "09171234567", note: "secret"
  });
  assert.deepEqual(Object.keys(publicQueue).sort(), ["queueNumber", "serviceLabel", "status"]);
});

async function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

test("HTTP Phase 3 flow: all 10 features, admin-only guards, no public leaks", async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: "pg-mem://phase3",
      JWT_SECRET: "phase3-test-secret",
      CLIENT_URL: "http://localhost:5173",
      ADMIN_NAME: "Phase3 Admin",
      ADMIN_EMAIL: "phase3-admin@example.com",
      ADMIN_PASSWORD: "AdminPass123",
      SEED_SAMPLE_DATA: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let childLog = "";
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  const request = async (method, route, { token, body } = {}) => {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* csv */ }
    return { status: response.status, json, text, headers: response.headers };
  };
  try {
    let healthy = false;
    for (let i = 0; i < 60 && !healthy; i += 1) {
      try { healthy = (await request("GET", "/health")).json?.status === "ok"; } catch { /* boot */ }
      if (!healthy) await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(healthy, true, childLog);

    const admin = (await request("POST", "/auth/login", { body: { email: "phase3-admin@example.com", password: "AdminPass123" } })).json.token;
    const customer = (await request("POST", "/auth/register", {
      body: { firstName: "Phase", lastName: "Customer", contact: "phase3-customer@example.com", password: "Customer123", birthDate: "2000-01-15", gender: "prefer_not_to_say" }
    })).json.token;
    assert.ok(admin && customer);

    // Guest repair + a second repair on same phone (repeat customer).
    const guest = await request("POST", "/repairs/public", {
      body: { name: "Repeat Juan", deviceType: "phone", brand: "Infinix", model: "Smart 8", issueDescription: "Basag LCD", contactNumber: "0917 123 4567" }
    });
    assert.equal(guest.status, 201, guest.text);
    const second = await request("POST", "/repairs/public", {
      body: { name: "Repeat Juan", deviceType: "phone", brand: "Infinix", model: "Smart 8", issueDescription: "Battery drains fast", contactNumber: "09171234567" }
    });
    assert.equal(second.status, 201, second.text);
    const repairs = await request("GET", "/repairs?limit=100", { token: admin });
    const repair = repairs.json.repairRequests.find((r) => r.requestNumber === guest.json.requestNumber);
    assert.ok(repair);
    const id = repair._id;

    // Admin-only guards: guest 401, customer 403.
    for (const [method, route, body] of [
      ["GET", "/repairs/admin/inventory"],
      ["GET", "/repairs/admin/costing-summary"],
      ["GET", "/repairs/admin/queue"],
      ["GET", "/repairs/admin/export/repairs"],
      ["GET", `/repairs/${id}/message-templates`],
      ["PATCH", `/repairs/${id}/costing`, { totalPaid: 1 }],
      ["PATCH", `/repairs/${id}/warranty`, { claimStatus: "none" }],
      ["POST", "/repairs/admin/estimate-rates", { serviceKey: "lcd", minPrice: 1, maxPrice: 2 }]
    ]) {
      assert.equal((await request(method, route, { body })).status, 401, route);
      assert.equal((await request(method, route, { token: customer, body })).status, 403, route);
    }

    // 1. Public tracking: admin ETA/note, timeline steps, no leaks.
    const eta = new Date(Date.now() + 2 * 86400000).toISOString();
    const pub = await request("PATCH", `/repairs/${id}/public-info`, {
      token: admin, body: { publicNote: "Naghihintay ng LCD.", etaAt: eta, messengerContact: "juan.delacruz" }
    });
    assert.equal(pub.status, 200, pub.text);
    assert.equal(pub.json.repairRequest.messengerUrl, "https://m.me/juan.delacruz");
    const tracked = await request("POST", "/repairs/track", { body: { requestNumber: guest.json.requestNumber, contactNumber: "09171234567" } });
    assert.equal(tracked.status, 200, tracked.text);
    assert.equal(tracked.json.repairRequest.publicNote, "Naghihintay ng LCD.");
    assert.ok(tracked.json.repairRequest.etaAt);
    assert.ok(tracked.json.repairRequest.statusSteps.length >= 7);
    assert.equal(tracked.json.repairRequest.warranty.underWarranty, null);
    for (const leak of ["09171234567", "Repeat Juan", "juan.delacruz", "costing", "profit"]) {
      assert.equal(JSON.stringify(tracked.json).includes(leak), false, leak);
    }

    // 2. Templates: six English, link present, no auto-send.
    const templates = await request("GET", `/repairs/${id}/message-templates`, { token: admin });
    assert.equal(templates.status, 200, templates.text);
    assert.equal(templates.json.templates.length, 6);
    assert.equal(templates.json.autoSend, false);
    assert.equal(templates.json.messengerUrl, "https://m.me/juan.delacruz");
    assert.match(templates.json.templates[0].text, /We received your/);

    // 3. Estimate: no rate = no invented price; admin rate = range.
    const noRate = await request("POST", "/repairs/estimate", { body: { serviceKey: "lcd", deviceType: "phone", issue: "cracked" } });
    assert.equal(noRate.json.estimate.hasEstimate, false);
    assert.equal(noRate.json.estimate.minPrice, null);
    const rate = await request("POST", "/repairs/admin/estimate-rates", {
      token: admin, body: { serviceKey: "lcd", deviceType: "phone", issueKeyword: "cracked", minPrice: 900, maxPrice: 1400, note: "Depends on the model" }
    });
    assert.equal(rate.status, 201, rate.text);
    const withRate = await request("POST", "/repairs/estimate", { body: { serviceKey: "lcd", deviceType: "phone", issue: "Cracked screen" } });
    assert.equal(withRate.json.estimate.minPrice, 900);
    assert.equal(withRate.json.estimate.maxPrice, 1400);
    assert.match(withRate.json.estimate.disclaimer, /final price/);
    const badRate = await request("POST", "/repairs/admin/estimate-rates", { token: admin, body: { serviceKey: "lcd", minPrice: 2000, maxPrice: 1000 } });
    assert.equal(badRate.status, 400);

    // Locked process ops repair: parts/costing/warranty/photos move only
    // at their step, so advance a customer-owned booking properly.
    const opsBooking = await request("POST", "/repairs", {
      token: customer,
      body: { contactNumber: "09171234567", deviceType: "phone", brand: "Infinix", model: "Smart 8", issueDescription: "Basag LCD", serviceLabel: "Phone LCD / screen replacement" }
    });
    assert.ok([200, 201].includes(opsBooking.status), opsBooking.text);
    const opsId = opsBooking.json.repairRequest._id;
    const opsRequestNumber = opsBooking.json.repairRequest.requestNumber;
    assert.equal((await request("PATCH", `/repairs/${opsId}/status`, { token: admin, body: { status: "reviewing", note: "Checking LCD.", summary: "Accept booking", confirmIrreversible: true } })).status, 200);
    assert.equal((await request("POST", `/technicians/repairs/${opsId}/assign`, { token: admin, body: { assigneeType: "admin", confirmIrreversible: true } })).status, 200);
    assert.equal((await request("PATCH", `/repairs/${opsId}/finalize`, { token: admin, body: { technicianNotes: "LCD diagnosis confirmed." } })).status, 200);
    assert.equal((await request("PATCH", `/repairs/${opsId}/quote`, { token: admin, body: { laborFee: 300, partsFee: 700, otherFee: 0, confirmIrreversible: true } })).status, 200);
    assert.equal((await request("PATCH", `/repairs/${opsId}/quote/respond`, { token: customer, body: { decision: "approve", confirmIrreversible: true } })).status, 200);
    const photo = await request("POST", `/repairs/${opsId}/photos/link`, {
      token: admin, body: { kind: "before", url: "https://example.com/before.jpg", caption: "Basag LCD" }
    });
    assert.equal(photo.status, 200, photo.text);

    // 4. Inventory: CRUD, low stock, link deducts, unlink restores, oversell blocked.
    const part = await request("POST", "/repairs/admin/inventory", {
      token: admin, body: { name: "LCD Smart 8", compatibleModels: "Smart 8, Smart 7", stock: 2, cost: 450, supplierNote: "Supplier A", lowStockThreshold: 1 }
    });
    assert.equal(part.status, 201, part.text);
    const partId = part.json.part._id;
    assert.equal(part.json.part.lowStock, false);
    const linked = await request("POST", `/repairs/${opsId}/parts/link`, { token: admin, body: { inventoryPartId: partId, quantity: 1 } });
    assert.equal(linked.status, 200, linked.text);
    assert.equal(linked.json.part.stock, 1);
    assert.equal(linked.json.part.lowStock, true);
    assert.equal(linked.json.repairRequest.partsUsed[0].cost, 450);
    const oversell = await request("POST", `/repairs/${opsId}/parts/link`, { token: admin, body: { inventoryPartId: partId, quantity: 5 } });
    assert.equal(oversell.status, 409);
    const entryId = linked.json.repairRequest.partsUsed[0]._id;
    const unlinked = await request("DELETE", `/repairs/${opsId}/parts/${entryId}`, { token: admin });
    assert.equal(unlinked.status, 200, unlinked.text);
    const inventory = await request("GET", "/repairs/admin/inventory", { token: admin });
    assert.equal(inventory.json.parts[0].stock, 2, "stock restored after unlink");
    await request("POST", `/repairs/${opsId}/parts/link`, { token: admin, body: { inventoryPartId: partId, quantity: 1 } });

    assert.equal((await request("PATCH", `/repairs/${opsId}/schedule`, { token: admin, body: { scheduledAt: new Date(Date.now() + 86400000).toISOString(), confirmIrreversible: true } })).status, 200);
    assert.equal((await request("PATCH", `/repairs/${opsId}/status`, { token: admin, body: { status: "in_progress", summary: "LCD repair started.", confirmIrreversible: true } })).status, 200);
    assert.equal((await request("PATCH", `/repairs/${opsId}/finalize`, { token: admin, body: { finalSummary: "LCD replaced and tested." } })).status, 200);
    assert.equal((await request("PATCH", `/repairs/${opsId}/finalize`, { token: admin, body: { status: "for_approval", finalSummary: "LCD replaced and tested.", confirmIrreversible: true } })).status, 200);
    // 5. Costing is entered before Admin approval locks the money split.
    const costing = await request("PATCH", `/repairs/${opsId}/costing`, {
      token: admin, body: { laborCharge: 300, otherCost: 50 }
    });
    assert.equal((await request("POST", `/technicians/repairs/${opsId}/final-approval`, { token: admin, body: { action: "approve", amountCollected: 1000, partsCost: 450, paymentMethod: "cash", confirmIrreversible: true } })).status, 200);
    assert.equal((await request("PATCH", `/repairs/${opsId}/finalize`, { token: admin, body: { paymentStatus: "paid", paymentMethod: "cash", confirmIrreversible: true } })).status, 200);

    // Costing profit + today/month summary after Payment syncs totalPaid.
    assert.equal(costing.status, 200, costing.text);
    const costingAfterPayment = await request("PATCH", `/repairs/${opsId}/costing`, { token: admin, body: { laborCharge: 300, otherCost: 50 } });
    assert.equal(costingAfterPayment.status, 200, costingAfterPayment.text);
    assert.equal(costingAfterPayment.json.costing.totalPaid, 1000);
    assert.equal(costingAfterPayment.json.costing.partsCost, 450);
    assert.equal(costingAfterPayment.json.costing.profit, 500);
    const summary = await request("GET", "/repairs/admin/costing-summary", { token: admin });
    assert.equal(summary.json.summary.today.count, 1);
    assert.equal(summary.json.summary.today.profit, 500);
    assert.equal(summary.json.summary.month.totalPaid, 1000);

    // 6. Warranty: admin window, claim status, public under-warranty.
    const warranty = await request("PATCH", `/repairs/${opsId}/warranty`, {
      token: admin,
      body: { startsAt: new Date(Date.now() - 86400000).toISOString(), durationDays: 30, claimStatus: "none" }
    });
    assert.equal(warranty.status, 200, warranty.text);
    assert.equal(warranty.json.repairRequest.warranty.underWarranty, true);
    const claim = await request("PATCH", `/repairs/${opsId}/warranty`, { token: admin, body: { claimStatus: "claimed", claimNote: "Bumalik ang issue" } });
    assert.equal(claim.json.repairRequest.warranty.claimStatus, "claimed");
    const trackedWarranty = await request("POST", "/repairs/track", { body: { requestNumber: opsRequestNumber, contactNumber: "09171234567" } });
    assert.equal(trackedWarranty.json.repairRequest.warranty.underWarranty, true);
    assert.equal(JSON.stringify(trackedWarranty.json).includes("Bumalik"), false, "claim note stays admin-only");

    // 7. Photos: link was added at Schedule step; consent gate on tracking.
    let trackedPhotos = await request("POST", "/repairs/track", { body: { requestNumber: opsRequestNumber, contactNumber: "09171234567" } });
    assert.equal(trackedPhotos.json.repairRequest.photos.before.length, 0, "no consent, no public photo");
    await request("PATCH", `/repairs/${opsId}/photo-consent`, { token: admin, body: { granted: true, note: "Pumayag sa shop" } });
    trackedPhotos = await request("POST", "/repairs/track", { body: { requestNumber: opsRequestNumber, contactNumber: "09171234567" } });
    assert.equal(trackedPhotos.json.repairRequest.photos.before.length, 1);
    const badPhoto = await request("POST", `/repairs/${opsId}/photos/link`, { token: admin, body: { kind: "before", url: "javascript:alert(1)" } });
    assert.equal(badPhoto.status, 409, "photo edits locked at Ready step");

    // 8. Walk-in queue: numbers, status flow, public display privacy.
    const q1 = await request("POST", "/repairs/admin/queue", { token: admin, body: { customerName: "Walk Juan", contactNumber: "09170001111", serviceLabel: "LCD check" } });
    const q2 = await request("POST", "/repairs/admin/queue", { token: admin, body: { customerName: "Walk Maria", serviceLabel: "Battery" } });
    assert.equal(q1.json.entry.queueNumber, 1);
    assert.equal(q2.json.entry.queueNumber, 2);
    await request("PATCH", `/repairs/admin/queue/${q1.json.entry._id}`, { token: admin, body: { status: "serving" } });
    const publicQueue = await request("GET", "/repairs/queue/public");
    assert.equal(publicQueue.status, 200, publicQueue.text);
    assert.equal(publicQueue.json.nowServing[0].queueNumber, 1);
    assert.equal(publicQueue.json.waiting[0].queueNumber, 2);
    for (const leak of ["Walk Juan", "09170001111", "Walk Maria"]) {
      assert.equal(JSON.stringify(publicQueue.json).includes(leak), false, leak);
    }

    // 9. Repeat customer by phone.
    const history = await request("GET", "/repairs/admin/customers/search?phone=09171234567", { token: admin });
    assert.equal(history.status, 200, history.text);
    assert.equal(history.json.count, 3);
    assert.equal(history.json.totalPaid, 1000);

    // 10. CSV exports.
    for (const kind of ["repairs", "customers", "inventory"]) {
      const csv = await request("GET", `/repairs/admin/export/${kind}`, { token: admin });
      assert.equal(csv.status, 200, csv.text);
      assert.match(csv.headers.get("content-type"), /text\/csv/);
      assert.match(csv.headers.get("content-disposition"), new RegExp(`fixhub-${kind}-`));
      assert.ok(csv.text.split("\r\n").length >= 2, kind);
    }
    const repairsCsv = await request("GET", "/repairs/admin/export/repairs", { token: admin });
    assert.match(repairsCsv.text, /Repeat Juan/);
    assert.match(repairsCsv.text, /"500"/);
    assert.equal((await request("GET", "/repairs/admin/export/nope", { token: admin })).status, 404);
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      child.once("exit", resolve);
      setTimeout(() => { child.kill("SIGKILL"); resolve(); }, 3000);
    });
  }
});

test("frontend wiring: every Phase 3 feature has a page, route, and nav entry", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const repoDir = path.dirname(new URL("..", import.meta.url).pathname.replace(/\/$/, ""));
  const read = (relative) => fs.readFileSync(path.join(repoDir, relative), "utf8");
  const app = read("frontend/src/App.jsx");
  for (const route of [
    'path="/estimate"', 'path="/queue"', 'path="/admin/inventory"', 'path="/admin/queue"',
    'path="/admin/estimate"', 'path="/admin/costing"', 'path="/admin/backup"',
    'path="/admin/repairs"', 'path="/admin/repairs/:id/overview"', 'path="/admin/repairs/:id/payment"',
    'path="/admin/queue/new"', 'path="/admin/inventory/new"', 'path="/admin/bidding/new"',
    'path="/admin/bidding/:id"', 'path="/admin/settings/shop"', 'path="/admin/settings/payment"',
    'path="/admin/backup/restore"', 'path="/admin/customers/history"'
  ]) {
    assert.ok(app.includes(route), route);
  }
  const sidebar = read("frontend/src/components/layout/AdminSidebar.jsx");
  for (const label of ["Walk-in queue", "Inventory", "Estimate rates", "Costing / profit", "Backup", "Customers", "Admin home"]) {
    assert.ok(sidebar.includes(label), label);
  }
  const panel = read("frontend/src/components/repair/Phase3RepairPanel.jsx");
  for (const marker of ["Messenger templates", "Job costing", "Warranty", "consent", "Public tracking", "Parts from inventory"]) {
    assert.ok(panel.includes(marker), marker);
  }
  const workspace = read("frontend/src/pages/shared/RepairWorkspacePage.jsx");
  assert.ok(workspace.includes("Phase3RepairPanel"));
  assert.ok(workspace.includes("isAdminMode ?"));
  const track = read("frontend/src/pages/store/TrackRepairPage.jsx");
  for (const marker of ["process", "Repair progress", "publicNote", "etaAt", "underWarranty", "photos"]) {
    assert.ok(track.includes(marker), marker);
  }
  const customers = read("frontend/src/pages/admin/CustomersPage.jsx");
  assert.ok(customers.includes("Repeat customer by phone"));
  assert.ok(customers.includes("/repairs/admin/customers/search"));
  // No invented prices in the new public pages.
  for (const file of ["frontend/src/pages/store/EstimatePage.jsx", "frontend/src/pages/store/QueuePage.jsx"]) {
    assert.doesNotMatch(read(file), /₱\s?\d/, file);
  }
});
