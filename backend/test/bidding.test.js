// Bidding (MJ Dec 30, 2026 go): long-term auctions, no buy now, starting
// minimum PHP 1,000, next bid at least +PHP 100, anti-snipe +2 min,
// reserve hidden, contact never public, admin void/ban/cancel/relist/
// mark sold, sold archive, stats. pg-mem double only, no secrets.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import test from "node:test";

process.env.NODE_ENV = "test";

test("pure helpers: masking, status, minimum bid, reserve, serializers hide secrets", async () => {
  const svc = await import("../src/services/auctionService.js");
  assert.equal(svc.maskBidderName("Juan Dela Cruz"), "Ju••• C.");
  assert.equal(svc.maskBidderName("Ana"), "An•••");
  const now = new Date("2026-12-30T00:00:00Z");
  const base = {
    _id: "a1", title: "Phone", category: "phone", startingBid: 1000,
    reservePrice: 5000, currentBid: null, bidCount: 0, status: "live",
    startsAt: "2026-12-29T00:00:00Z", endsAt: "2027-01-05T00:00:00Z"
  };
  assert.equal(svc.effectiveStatus(base, now), "live");
  assert.equal(svc.effectiveStatus({ ...base, endsAt: "2026-12-30T12:00:00Z" }, now), "ending_soon");
  assert.equal(svc.effectiveStatus({ ...base, endsAt: "2026-12-29T00:00:00Z" }, now), "ended");
  assert.equal(svc.effectiveStatus({ ...base, startsAt: "2027-01-01T00:00:00Z" }, now), "upcoming");
  assert.equal(svc.minimumNextBid(base), 1000);
  assert.equal(svc.minimumNextBid({ ...base, currentBid: 1000 }), 1100);
  assert.equal(svc.reserveMet(base), false);
  assert.equal(svc.reserveMet({ ...base, currentBid: 5000 }), true);
  assert.equal(svc.reserveMet({ ...base, reservePrice: null }), null);

  const pub = svc.serializeAuctionPublic(base, now);
  assert.equal("reservePrice" in pub, false);
  assert.equal(JSON.stringify(pub).includes("5000"), false, "reserve amount must not leak");
  assert.equal(pub.reserveMet, false);
  const bidPub = svc.serializeBidPublic({
    _id: "b1", bidderName: "Juan Dela Cruz", contact: "09171234567",
    messengerName: "juan.dc", amount: 1100, status: "valid", createdAt: now
  });
  assert.equal(JSON.stringify(bidPub).includes("09171234567"), false);
  assert.equal(JSON.stringify(bidPub).includes("juan.dc"), false);
  assert.equal(bidPub.bidder, "Ju••• C.");

  assert.throws(
    () => svc.validateAuctionInput({ title: "X", category: "phone", startingBid: 999, endsAt: "2027-01-05" }),
    /at least ₱1,000/
  );
  assert.throws(
    () => svc.validateBidInput({ name: "Juan", contact: "123", amount: 1000 }),
    /mobile number/
  );
  assert.deepEqual(
    svc.validateBidInput({ name: "Juan", contact: "+63 917 123 4567", amount: 1000 }).contact,
    "09171234567"
  );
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

test("HTTP bidding flow: rules, atomic bids, privacy, admin actions", async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: "pg-mem://bidding-test",
      JWT_SECRET: "bidding-test-secret",
      CLIENT_URL: "http://localhost:5173",
      ADMIN_NAME: "Bidding Admin",
      ADMIN_EMAIL: "bidding-admin@example.com",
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
      body: { email: "bidding-admin@example.com", password: "AdminPass123" }
    })).json.token;
    const customer = (await request("POST", "/auth/register", {
      body: { firstName: "Bid", lastName: "Customer", contact: "bid-customer@example.com", password: "Customer123", birthDate: "2000-01-15", gender: "prefer_not_to_say" }
    })).json.token;
    assert.ok(admin && customer);

    // Admin guards: guest 401, customer 403.
    for (const [method, route, body] of [
      ["GET", "/auctions/admin"],
      ["POST", "/auctions/admin", { title: "X" }],
      ["POST", "/auctions/admin/bans", { contact: "09171234567" }]
    ]) {
      assert.equal((await request(method, route, { body })).status, 401, route);
      assert.equal((await request(method, route, { token: customer, body })).status, 403, route);
    }

    // Starting bid below PHP 1,000 and bad end date are rejected.
    const lowStart = await request("POST", "/auctions/admin", {
      token: admin,
      body: { title: "Cheap phone", category: "phone", startingBid: 500, endsAt: new Date(Date.now() + 7 * day).toISOString() }
    });
    assert.equal(lowStart.status, 400, lowStart.text);
    const pastEnd = await request("POST", "/auctions/admin", {
      token: admin,
      body: { title: "Past phone", category: "phone", startingBid: 1000, endsAt: new Date(Date.now() - day).toISOString() }
    });
    assert.equal(pastEnd.status, 400, pastEnd.text);

    // Create a long-term listing (MJ sets the end date), reserve hidden.
    const created = await request("POST", "/auctions/admin", {
      token: admin,
      body: {
        title: "Infinix Smart 8 4GB/128GB",
        category: "phone",
        brand: "Infinix",
        model: "Smart 8",
        condition: "Used, good",
        repairedIssue: "LCD replaced",
        repairHistory: "New LCD installed and tested",
        honestDefects: "Small scratch on the back cover",
        specs: [{ label: "RAM / Storage", value: "4GB / 128GB" }],
        testResults: [{ label: "LCD", result: "Pass" }, { label: "Battery", result: "Pass" }],
        photos: [{ url: "https://example.com/smart8.jpg", alt: "Actual unit" }],
        startingBid: 1000,
        reservePrice: 2500,
        endsAt: new Date(Date.now() + 7 * day).toISOString(),
        winnerReplyHours: 24,
        status: "live"
      }
    });
    assert.equal(created.status, 201, created.text);
    const id = created.json.auction._id;
    assert.equal(created.json.auction.reservePrice, 2500, "admin sees reserve");

    // Public list/detail: no reserve amount, server time present.
    const list = await request("GET", "/auctions?category=phone");
    assert.equal(list.status, 200);
    assert.equal(list.json.auctions.length, 1);
    assert.ok(list.json.serverNow);
    assert.equal(JSON.stringify(list.json).includes("2500"), false, "reserve leaked in list");
    const detail = await request("GET", `/auctions/${id}`);
    assert.equal(detail.json.auction.minimumNextBid, 1000);
    assert.equal(detail.json.auction.reserveMet, false);
    assert.equal(detail.json.auction.viewCount, 1);

    // Bid rules: below start rejected, 1,000 ok, +50 rejected, +100 ok.
    const bid = (name, contact, amount) =>
      request("POST", `/auctions/${id}/bids`, { body: { name, contact, amount } });
    assert.equal((await bid("Juan Dela Cruz", "09171234567", 900)).status, 409);
    const first = await bid("Juan Dela Cruz", "09171234567", 1000);
    assert.equal(first.status, 201, first.text);
    assert.equal(first.json.bid.bidder, "Ju••• C.");
    assert.equal(JSON.stringify(first.json).includes("09171234567"), false, "contact leaked in bid response");
    assert.equal((await bid("Ana Santos", "09179876543", 1050)).status, 409, "next bid must be +100");
    const second = await bid("Ana Santos", "09179876543", 1100);
    assert.equal(second.status, 201, second.text);
    assert.equal(second.json.auction.currentBid, 1100);
    assert.equal(second.json.auction.minimumNextBid, 1200);

    // Atomicity: two parallel bids at the same amount, exactly one wins.
    const [p1, p2] = await Promise.all([
      bid("Pedro Reyes", "09171111111", 1200),
      bid("Maria Clara", "09172222222", 1200)
    ]);
    assert.deepEqual([p1.status, p2.status].sort(), [201, 409], "exactly one parallel bid must win");

    // Public history masked, no contacts; admin sees contacts + winner.
    const pubDetail = await request("GET", `/auctions/${id}`);
    assert.equal(pubDetail.json.bids.length, 3);
    for (const leak of ["09171234567", "09179876543", "Juan Dela Cruz", "Ana Santos", "reservePrice"]) {
      assert.equal(JSON.stringify(pubDetail.json).includes(leak), false, `leak: ${leak}`);
    }
    const adminDetail = await request("GET", `/auctions/admin/${id}`, { token: admin });
    assert.equal(adminDetail.json.bids.length, 3);
    assert.ok(adminDetail.json.auction.winner.contact.startsWith("09"));
    assert.ok(adminDetail.json.templates.some((t) => t.key === "winner"));
    assert.equal(adminDetail.json.autoSend, false);

    // Watch count for dashboard.
    const watch = await request("POST", `/auctions/${id}/watch`, { body: { watching: true } });
    assert.equal(watch.json.watchCount, 1);

    // Void the winning bid: current bid recomputes to the next valid bid.
    const winnerBidId = adminDetail.json.auction.winner.bidId;
    const voided = await request("POST", `/auctions/admin/${id}/bids/${winnerBidId}/void`, {
      token: admin, body: { reason: "Bogus bid" }
    });
    assert.equal(voided.status, 200, voided.text);
    assert.equal(voided.json.auction.currentBid, 1100);
    assert.equal(voided.json.auction.bidCount, 2);

    // Ban that bidder: further bids from the number are refused.
    const banned = await request("POST", "/auctions/admin/bans", {
      token: admin, body: { bidId: winnerBidId, reason: "Bogus bidding" }
    });
    assert.equal(banned.status, 201, banned.text);
    const bannedContact = banned.json.contact;
    assert.equal((await bid("Bogus Bidder", bannedContact, 5000)).status, 403);

    // Anti-snipe: listing ending in 60 seconds extends by 2 minutes.
    const soon = await request("POST", "/auctions/admin", {
      token: admin,
      body: {
        title: "Ending soon laptop", category: "laptop", startingBid: 1000,
        // Started 2 days ago so total duration clears the 24h
        // long-term floor while still ending in 60s (anti-snipe).
        startsAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
        endsAt: new Date(Date.now() + 60000).toISOString(), status: "live"
      }
    });
    assert.equal(soon.status, 201, soon.text);
    const soonId = soon.json.auction._id;
    assert.equal(soon.json.auction.status, "ending_soon");
    const snipe = await request("POST", `/auctions/${soonId}/bids`, {
      body: { name: "Sniper Sam", contact: "09173333333", amount: 1000 }
    });
    assert.equal(snipe.status, 201, snipe.text);
    assert.equal(snipe.json.extended, true);
    assert.ok(new Date(snipe.json.auction.endsAt) - Date.now() > 150000, "end extended ~2 min");

    // Ended listing refuses bids; mark sold puts it in the sold archive.
    const ended = await request("POST", `/auctions/admin/${soonId}/action`, {
      token: admin, body: { action: "end_early" }
    });
    assert.equal(ended.json.auction.status, "ended");
    assert.equal(
      (await request("POST", `/auctions/${soonId}/bids`, {
        body: { name: "Late Larry", contact: "09174444444", amount: 2000 }
      })).status,
      409
    );
    const sold = await request("POST", `/auctions/admin/${soonId}/action`, {
      token: admin, body: { action: "mark_sold" }
    });
    assert.equal(sold.json.auction.status, "sold");
    assert.equal(sold.json.auction.soldPrice, 1000);
    const archive = await request("GET", "/auctions?status=sold");
    assert.equal(archive.json.auctions.length, 1);
    assert.equal(archive.json.auctions[0].soldPrice, 1000);

    // Relist the main listing copy with a fresh end date; cancel works.
    const relisted = await request("POST", `/auctions/admin/${id}/action`, {
      token: admin,
      body: { action: "relist", endsAt: new Date(Date.now() + 5 * day).toISOString() }
    });
    assert.equal(relisted.status, 201, relisted.text);
    assert.equal(relisted.json.auction.currentBid, null);
    assert.equal(relisted.json.auction.relistedFromId, id);
    const cancelled = await request("POST", `/auctions/admin/${relisted.json.auction._id}/action`, {
      token: admin, body: { action: "cancel" }
    });
    assert.equal(cancelled.json.auction.status, "cancelled");
    assert.equal((await request("GET", `/auctions/${relisted.json.auction._id}`)).status, 404);

    // Dashboard stats.
    const adminList = await request("GET", "/auctions/admin", { token: admin });
    assert.equal(adminList.json.stats.totalListings, 3);
    assert.ok(adminList.json.stats.totalBids >= 3);
    assert.equal(adminList.json.stats.soldCount, 1);
    assert.equal(adminList.json.stats.soldTotal, 1000);
    assert.ok(adminList.json.stats.byCategory.phone);
    assert.ok(adminList.json.stats.totalWatchers >= 1);

    // Rate limit: 10 attempts per IP+contact per 10 minutes, then 429.
    let lastStatus = 0;
    for (let i = 0; i < 11; i += 1) {
      lastStatus = (await bid("Spammy Sue", "09175555555", 100)).status;
    }
    assert.equal(lastStatus, 429);
  } finally {
    child.kill("SIGTERM");
  }
});
