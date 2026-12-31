// Admin Users (MJ Jan 1, 2027): "maglagay ka sa admin ng mga new user
// para makita ko kung ilan ang active". Stats (total/new/active),
// newest-first list, search/filter, admin-only auth, and privacy
// (masked contact, no password/hash/token/secrets/money).
// pg-mem double only, no secrets.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import test from "node:test";

process.env.NODE_ENV = "test";

const DAY = 86400000;

test("pure stats/status/masking/filter with fixed dates", async () => {
  const svc = await import("../src/services/adminUsersService.js");
  const now = new Date("2027-01-15T04:00:00Z"); // Jan 15, 12:00 Manila
  const users = [
    { _id: "u1", name: "New Today", email: "newtoday@example.com", phone: "09171234567", createdAt: new Date(now - 3600000), lastLoginAt: new Date(now - 1800000) },
    { _id: "u2", name: "New Week", email: "week@example.com", createdAt: new Date(now - 3 * DAY), presence: { lastActiveAt: new Date(now - 2 * DAY) } },
    { _id: "u3", name: "Active Old", email: "active@example.com", createdAt: new Date(now - 90 * DAY), lastLoginAt: new Date(now - 5 * DAY) },
    { _id: "u4", name: "Inactive Old", email: "inactive@example.com", createdAt: new Date(now - 90 * DAY), lastLoginAt: new Date(now - 45 * DAY) },
    { _id: "u5", name: "Never Active", email: "never@example.com", createdAt: new Date(now - 20 * DAY) }
  ];
  const stats = svc.computeUserStats(users, now);
  assert.deepEqual(stats, {
    totalUsers: 5,
    newToday: 1,
    newThisWeek: 2,
    newThisMonth: 3,
    activeToday: 1,
    active7Days: 3,
    active30Days: 3
  });
  assert.equal(svc.userStatus(users[0], now), "new");
  assert.equal(svc.userStatus(users[2], now), "active");
  assert.equal(svc.userStatus(users[3], now), "inactive");
  assert.equal(svc.userStatus(users[4], now), "inactive");

  const serialized = svc.serializeAdminUser(
    { ...users[0], password: "$2a$hash", passwordResetToken: "secret", pushTokens: [{ token: "push-secret" }] },
    { bookings: 2, bids: 3 },
    now
  );
  const json = JSON.stringify(serialized);
  assert.equal(json.includes("newtoday@example.com"), false, "email masked");
  assert.equal(json.includes("09171234567"), false, "phone masked");
  assert.equal(json.includes("hash"), false);
  assert.equal(json.includes("secret"), false);
  assert.equal(serialized.bookings, 2);
  assert.equal(serialized.bids, 3);
  assert.equal(serialized.status, "new");

  assert.equal(svc.filterAdminUsers(users, { filter: "new" }, now).length, 2);
  assert.equal(svc.filterAdminUsers(users, { filter: "active" }, now).length, 1);
  assert.equal(svc.filterAdminUsers(users, { filter: "inactive" }, now).length, 2);
  assert.equal(svc.filterAdminUsers(users, { search: "week@" }, now).length, 1);
  assert.equal(svc.maskEmail("juan.delacruz@gmail.com"), "ju•••@gmail.com");
  assert.equal(svc.maskPhone("+639171234567"), "6391•••567");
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

test("HTTP overview: admin only, stats, newest first, search/filter, privacy, counts", async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: "pg-mem://admin-users",
      JWT_SECRET: "test-secret-for-admin-users",
      CLIENT_URL: "http://localhost:5173",
      ADMIN_NAME: "Users Admin",
      ADMIN_EMAIL: "users-admin@example.com",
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
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: response.status, json, text };
  };

  try {
    let healthy = false;
    for (let i = 0; i < 60 && !healthy; i += 1) {
      try { healthy = (await request("GET", "/health")).json?.status === "ok"; } catch { /* boot */ }
      if (!healthy) await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(healthy, true, childLog);

    const admin = (await request("POST", "/auth/login", {
      body: { email: "users-admin@example.com", password: "AdminPass123" }
    })).json.token;
    const first = await request("POST", "/auth/register", {
      body: { firstName: "First", lastName: "User", contact: "first.user@example.com", password: "Customer123", birthDate: "2000-01-15" }
    });
    assert.equal(first.status, 201, first.text);
    const second = await request("POST", "/auth/register", {
      body: { firstName: "Second", lastName: "User", contact: "09179876543", password: "Customer123", birthDate: "2001-02-20" }
    });
    assert.equal(second.status, 201, second.text);
    const customerToken = first.json.token;

    // Auth: guest 401, customer 403, admin 200.
    assert.equal((await request("GET", "/users/admin/overview")).status, 401);
    assert.equal((await request("GET", "/users/admin/overview", { token: customerToken })).status, 403);

    // One booking + one bid for the first user, for the counts.
    const booking = await request("POST", "/repairs", {
      token: customerToken,
      body: {
        name: "First User",
        deviceType: "phone",
        brand: "Infinix",
        model: "Smart 8",
        issueDescription: "Cracked LCD",
        contactNumber: "09171234567"
      }
    });
    assert.equal(booking.status, 201, booking.text);

    const listing = await request("POST", "/auctions/admin", {
      token: admin,
      body: {
        title: "Infinix Smart 8",
        category: "phone",
        startingBid: 1000,
        endsAt: new Date(Date.now() + 7 * DAY).toISOString(),
        photos: [{ url: "https://example.com/unit.jpg", alt: "Actual unit" }]
      }
    });
    assert.equal(listing.status, 201, listing.text);
    const bid = await request("POST", `/auctions/${listing.json.auction._id}/bids`, {
      token: customerToken,
      body: { name: "First User", contact: "09171234567", amount: 1000 }
    });
    assert.ok([200, 201].includes(bid.status), bid.text);

    const overview = await request("GET", "/users/admin/overview", { token: admin });
    assert.equal(overview.status, 200, overview.text);
    assert.equal(overview.json.stats.totalUsers, 2, "admin not counted");
    assert.equal(overview.json.stats.newToday, 2);
    assert.equal(overview.json.stats.newThisWeek, 2);
    assert.equal(overview.json.stats.newThisMonth, 2);
    assert.equal(overview.json.stats.activeToday, 2);
    assert.equal(overview.json.stats.active7Days, 2);
    assert.equal(overview.json.stats.active30Days, 2);
    assert.equal(overview.json.users.length, 2);
    assert.equal(overview.json.users[0].name, "Second User", "newest first");
    assert.equal(overview.json.users[0].status, "new");
    const firstRow = overview.json.users.find((user) => user.name === "First User");
    assert.equal(firstRow.bookings, 1);
    assert.equal(firstRow.bids, 1);
    assert.ok(firstRow.joinedAt && firstRow.lastActiveAt);

    // Privacy: nothing sensitive in the payload.
    const payload = JSON.stringify(overview.json);
    for (const forbidden of ["first.user@example.com", "09179876543", "password", "token", "pushTokens", "birthDate"]) {
      assert.equal(payload.includes(forbidden), false, `payload must not contain ${forbidden}`);
    }
    assert.ok(firstRow.email.includes("•••"), "email masked");

    // Search + filter.
    const searched = await request("GET", "/users/admin/overview?search=second", { token: admin });
    assert.equal(searched.json.users.length, 1);
    assert.equal(searched.json.users[0].name, "Second User");
    const newOnly = await request("GET", "/users/admin/overview?filter=new", { token: admin });
    assert.equal(newOnly.json.totalMatched, 2);
    const inactiveOnly = await request("GET", "/users/admin/overview?filter=inactive", { token: admin });
    assert.equal(inactiveOnly.json.totalMatched, 0);
  } finally {
    child.kill("SIGTERM");
  }
});
