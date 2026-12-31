// Bidding watchers (Jan 1, 2027): real backend watcher rows, idempotent
// watch/unwatch, count-only privacy, signed-in outbid / ending-soon /
// winner notifications, device alert + sort helpers. pg-mem double only.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import test from "node:test";

process.env.NODE_ENV = "test";

test("pure: watcher identity hashing + device alerts/sort", async () => {
  const svc = await import("../src/services/auctionService.js");
  const deviceA = svc.watcherIdentity({ deviceToken: "device-token-aaaa-1111" });
  const deviceAAgain = svc.watcherIdentity({ deviceToken: "device-token-aaaa-1111" });
  const deviceB = svc.watcherIdentity({ deviceToken: "device-token-bbbb-2222" });
  assert.equal(deviceA.watcherKey, deviceAAgain.watcherKey, "same device = same watcher");
  assert.notEqual(deviceA.watcherKey, deviceB.watcherKey);
  assert.equal(deviceA.watcherKey.includes("device-token"), false, "raw token never stored");
  // Same phone, guest then signed in: still one watcher, userId linked.
  const signedInSameDevice = svc.watcherIdentity({
    user: { _id: "user123" },
    deviceToken: "device-token-aaaa-1111"
  });
  assert.equal(signedInSameDevice.watcherKey, deviceA.watcherKey);
  assert.equal(signedInSameDevice.userId, "user123");
  // No token: account identity; neither: anon fallback still stable.
  assert.equal(svc.watcherIdentity({ user: { _id: "user123" } }).userId, "user123");
  assert.equal(
    svc.watcherIdentity({ ip: "1.2.3.4", userAgent: "Phone" }).watcherKey,
    svc.watcherIdentity({ ip: "1.2.3.4", userAgent: "Phone" }).watcherKey
  );

  const ui = await import("../../frontend/src/utils/auctions.js");
  const sorted = ui.sortWatchlist([
    { _id: "sold1", status: "sold", endsAt: "2027-01-01T00:00:00Z" },
    { _id: "live1", status: "live", endsAt: "2027-01-09T00:00:00Z" },
    { _id: "soon1", status: "ending_soon", endsAt: "2027-01-02T00:00:00Z" },
    { _id: "live2", status: "live", endsAt: "2027-01-05T00:00:00Z" }
  ]);
  assert.deepEqual(sorted.map((a) => a._id), ["soon1", "live2", "live1", "sold1"]);

  const alerts = ui.watchlistAlerts(
    [
      { _id: "a1", title: "Phone A", status: "live", currentBid: 1500 },
      { _id: "a2", title: "Phone B", status: "ending_soon", currentBid: 1000 },
      { _id: "a3", title: "Phone C", status: "ended", currentBid: 2000 },
      { _id: "a4", title: "Phone D", status: "live", currentBid: 1000 }
    ],
    { a1: 1200, a3: 2000, a4: 1000 }
  );
  assert.deepEqual(alerts.map((a) => a.kind), ["outbid", "winner", "ending_soon"]);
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

test("HTTP watchers: idempotent count, privacy, alerts", async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: "pg-mem://bidding-watchers-test",
      JWT_SECRET: "test-secret-for-watchers",
      CLIENT_URL: "http://localhost:5173",
      ADMIN_NAME: "Watcher Admin",
      ADMIN_EMAIL: "watcher-admin@example.com",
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
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: response.status, json, text };
  };
  const day = 86400000;
  try {
    let healthy = false;
    for (let i = 0; i < 60 && !healthy; i += 1) {
      try { healthy = (await request("GET", "/health")).json?.status === "ok"; } catch { /* boot */ }
      if (!healthy) await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(healthy, true, childLog);

    const admin = (await request("POST", "/auth/login", {
      body: { email: "watcher-admin@example.com", password: "AdminPass123" }
    })).json.token;
    const customer = (await request("POST", "/auth/register", {
      body: { firstName: "Watch", lastName: "Customer", contact: "watch-customer@example.com", password: "Customer123", birthDate: "2000-01-15", gender: "prefer_not_to_say" }
    })).json.token;
    assert.ok(admin && customer);

    const created = await request("POST", "/auctions/admin", {
      token: admin,
      body: {
        title: "Watcher Test Phone 4GB/128GB",
        category: "phone",
        condition: "Used, good",
        honestDefects: "Small scratch",
        photos: [{ url: "https://example.com/phone.jpg", alt: "Actual unit" }],
        startingBid: 1000,
        endsAt: new Date(Date.now() + 7 * day).toISOString(),
        status: "live"
      }
    });
    assert.equal(created.status, 201, created.text);
    const id = created.json.auction._id;
    assert.equal(created.json.auction.watchCount, 0);

    const watch = (deviceToken, watching = true, token) =>
      request("POST", `/auctions/${id}/watch`, { token, body: { watching, deviceToken } });

    // Idempotent: same device twice = one watcher; second device = two.
    assert.equal((await watch("device-token-aaaa-1111")).json.watchCount, 1);
    assert.equal((await watch("device-token-aaaa-1111")).json.watchCount, 1, "duplicate watch must not inflate");
    assert.equal((await watch("device-token-bbbb-2222")).json.watchCount, 2);
    // Unwatch is idempotent too, never negative.
    assert.equal((await watch("device-token-aaaa-1111", false)).json.watchCount, 1);
    assert.equal((await watch("device-token-aaaa-1111", false)).json.watchCount, 1);
    assert.equal((await watch("device-token-never-watched", false)).json.watchCount, 1);
    // Signed-in on a device, then same device as guest: still one row.
    assert.equal((await watch("device-token-cccc-3333", true, customer)).json.watchCount, 2);
    assert.equal((await watch("device-token-cccc-3333")).json.watchCount, 2, "guest+login same phone = one watcher");

    // Count is real in list/detail/admin; identities never leak.
    const list = await request("GET", "/auctions");
    assert.equal(list.json.auctions.find((a) => a._id === id).watchCount, 2);
    const detail = await request("GET", `/auctions/${id}`);
    assert.equal(detail.json.auction.watchCount, 2);
    const adminList = await request("GET", "/auctions/admin", { token: admin });
    assert.equal(adminList.json.auctions.find((a) => a._id === id).watchCount, 2);
    assert.equal(adminList.json.stats.totalWatchers, 2);
    for (const payload of [list, detail, adminList]) {
      for (const leak of ["device-token", "watcherKey", "watch-customer@example.com"]) {
        assert.equal(JSON.stringify(payload.json).includes(leak), false, `watcher leak: ${leak}`);
      }
    }

    // Signed-in customer bids (auto-watch, same device row), guest outbids:
    // customer gets an outbid notification, count stays honest.
    const customerBid = await request("POST", `/auctions/${id}/bids`, {
      token: customer,
      body: { name: "Watch Customer", contact: "09171234567", amount: 1000, deviceToken: "device-token-cccc-3333" }
    });
    assert.equal(customerBid.status, 201, customerBid.text);
    assert.equal(customerBid.json.auction.watchCount, 2, "bidder auto-watch reuses device row");
    const guestBid = await request("POST", `/auctions/${id}/bids`, {
      body: { name: "Guest Bidder", contact: "09179876543", amount: 1100, deviceToken: "device-token-dddd-4444" }
    });
    assert.equal(guestBid.status, 201, guestBid.text);
    assert.equal(guestBid.json.auction.watchCount, 3, "new guest bidder device becomes a watcher");

    let notifications = (await request("GET", "/notifications", { token: customer })).json;
    const listOf = (payload) => payload.notifications || payload.items || payload || [];
    assert.ok(
      listOf(notifications).some((n) => n.type === "bidding_outbid"),
      `outbid notification missing: ${JSON.stringify(notifications).slice(0, 400)}`
    );

    // Ending soon: signed-in watcher notified once, not on every load.
    const soon = await request("POST", "/auctions/admin", {
      token: admin,
      body: {
        title: "Ending Soon Watcher Phone",
        category: "phone",
        startingBid: 1000,
        startsAt: new Date(Date.now() - 2 * day).toISOString(),
        endsAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
        status: "live"
      }
    });
    assert.equal(soon.status, 201, soon.text);
    const soonId = soon.json.auction._id;
    await request("POST", `/auctions/${soonId}/watch`, {
      token: customer,
      body: { watching: true, deviceToken: "device-token-cccc-3333" }
    });
    await request("GET", "/auctions", { token: customer });
    await request("GET", "/auctions", { token: customer });
    notifications = (await request("GET", "/notifications", { token: customer })).json;
    assert.equal(
      listOf(notifications).filter((n) => n.type === "bidding_ending_soon").length,
      1,
      "ending-soon alert exactly once"
    );

    // Winner: customer is highest on the ending-soon unit, admin ends
    // early + starts winner contact -> winner notification.
    const winBid = await request("POST", `/auctions/${soonId}/bids`, {
      token: customer,
      body: { name: "Watch Customer", contact: "09171234567", amount: 1000, deviceToken: "device-token-cccc-3333" }
    });
    assert.equal(winBid.status, 201, winBid.text);
    const endedEarly = await request("POST", `/auctions/admin/${soonId}/action`, {
      token: admin,
      body: { action: "end_early" }
    });
    assert.equal(endedEarly.status, 200, endedEarly.text);
    notifications = (await request("GET", "/notifications", { token: customer })).json;
    assert.ok(
      listOf(notifications).some((n) => n.type === "bidding_winner"),
      `winner notification missing: ${JSON.stringify(notifications).slice(0, 400)}`
    );
  } finally {
    child.kill("SIGTERM");
  }
});
