// Guest contact reply reachability (MJ bug Jan 1, 2027): a guest sent
// the contact form, MJ replied in Admin Messages, and the guest could
// not see or answer the reply because they have no account. Covered:
// reference + private token (hash only), guest sees/replies, unread +
// notification, safe email link (mock Resend), wrong proof, cross-
// thread privacy, rotation/revoke, recovery rate limit, and legacy
// contact-message migration. pg-mem double only, no secrets.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import net from "node:net";
import test from "node:test";
import {
  generateContactReference,
  guestContactProofMatches,
  hashGuestContactToken,
  issueGuestContactToken,
  verifyGuestContactToken
} from "../src/services/guestContactAccess.js";

process.env.NODE_ENV = "test";

test("guest contact token: hash only, expiry, revoke, proof matching", () => {
  assert.match(generateContactReference(), /^MSG-[A-Z2-9]{8}$/);
  const conversation = {};
  const { token, expiresAt } = issueGuestContactToken(conversation, new Date("2027-01-01T00:00:00Z"));
  assert.ok(token.length >= 40);
  assert.equal(conversation.guestAccessTokenHash, hashGuestContactToken(token));
  assert.notEqual(conversation.guestAccessTokenHash, token);
  assert.ok(expiresAt > new Date("2027-03-01T00:00:00Z"));
  assert.equal(verifyGuestContactToken(conversation, token, new Date("2027-01-02T00:00:00Z")), true);
  assert.equal(verifyGuestContactToken(conversation, `${token}x`, new Date("2027-01-02T00:00:00Z")), false);
  // Expired and revoked tokens are dead.
  assert.equal(verifyGuestContactToken(conversation, token, new Date("2028-01-01T00:00:00Z")), false);
  conversation.guestAccessTokenRevokedAt = new Date("2027-01-03T00:00:00Z");
  assert.equal(verifyGuestContactToken(conversation, token, new Date("2027-01-04T00:00:00Z")), false);

  const stored = { guestEmail: "ana@example.com", guestContact: "09171234567" };
  assert.equal(guestContactProofMatches(stored, { proof: "ANA@example.com" }), true);
  assert.equal(guestContactProofMatches(stored, { proof: "+63 917 123 4567" }), true);
  assert.equal(guestContactProofMatches(stored, { proof: "09171234568" }), false);
  assert.equal(guestContactProofMatches(stored, { proof: "" }), false);
  assert.equal(guestContactProofMatches({ guestEmail: "", guestContact: "" }, { proof: "" }), false);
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

test("guest submit -> admin reply -> guest sees/replies -> admin sees; privacy + email mock", async () => {
  const emails = [];
  const mockResend = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      try { emails.push(JSON.parse(body)); } catch { emails.push({ raw: body }); }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ id: "mock-email" }));
    });
  });
  await new Promise((resolve) => mockResend.listen(0, "127.0.0.1", resolve));
  const mockPort = mockResend.address().port;

  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: "pg-mem://guest-contact-thread",
      JWT_SECRET: "guest-contact-test-secret-123456",
      CLIENT_URL: "https://fixhub.example",
      ADMIN_NAME: "Contact Admin",
      ADMIN_EMAIL: "contact-admin@example.com",
      ADMIN_PASSWORD: "AdminPass123",
      SEED_SAMPLE_DATA: "",
      RESEND_API_KEY: "test-resend-key",
      ALERT_FROM_EMAIL: "alerts@example.com",
      RESEND_API_URL: `http://127.0.0.1:${mockPort}/emails`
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
    try { json = JSON.parse(text); } catch { /* keep null */ }
    return { status: response.status, json, text };
  };

  try {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        const health = await fetch(`${base}/health`);
        if (health.ok) break;
      } catch { /* not up yet */ }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const login = await request("POST", "/auth/login", {
      body: { email: "contact-admin@example.com", password: "AdminPass123" }
    });
    assert.equal(login.status, 200, login.text || childLog);
    const admin = login.json.token;

    // Guest submits a plain contact message (no repair, no account).
    const sent = await request("POST", "/contact", {
      body: {
        name: "Ana Guest",
        email: "ana@example.com",
        contactNumber: "09171234567",
        message: "Hello po, magkano po battery replacement ng Infinix Smart 8?"
      }
    });
    assert.equal(sent.status, 201, sent.text);
    assert.match(sent.json.reference, /^MSG-[A-Z2-9]{8}$/);
    assert.ok(sent.json.guestAccessToken?.length >= 40, "private token issued once");
    assert.ok(sent.json.accessPath.includes("#t="), "token rides in fragment");
    assert.equal(sent.json.threadPath, `/contact/thread?ref=${sent.json.reference}`);
    const guestToken = sent.json.guestAccessToken;
    const reference = sent.json.reference;
    const conversationId = sent.json.conversationId;

    // Guest can reopen the thread with the token; no private leak.
    const thread = await request("GET", "/contact/thread", { token: guestToken });
    assert.equal(thread.status, 200, thread.text);
    assert.equal(thread.json.conversation.messages.length, 1);
    assert.equal(thread.json.unreadCount, 0);
    assert.ok(!thread.text.includes("guestAccessTokenHash"), "hash never serialized");
    assert.ok(!thread.text.includes(guestToken), "token never echoed");
    assert.equal(thread.json.conversation.customer.email, "", "guest email hidden from guest view");

    // No token / account token cannot open the guest thread.
    assert.equal((await request("GET", "/contact/thread")).status, 401);
    assert.equal((await request("GET", "/contact/thread", { token: admin })).status, 401);

    // Admin sees the private-link state (not the hash) + reference.
    const inbox = await request("GET", "/conversations", { token: admin });
    const adminThread = inbox.json.conversations.find((c) => c._id === conversationId);
    assert.ok(adminThread, "contact thread in admin inbox");
    assert.equal(adminThread.contactReference, reference);
    assert.equal(adminThread.guestAccess.hasPrivateLink, true);
    assert.ok(!JSON.stringify(adminThread).includes("guestAccessTokenHash"));

    // Admin replies.
    const reply = await request("POST", `/conversations/${conversationId}/messages`, {
      token: admin,
      body: { message: "SECRET-REPLY-TEXT hello Ana, battery po ay depende sa model." }
    });
    assert.equal(reply.status, 201, reply.text);

    // Guest unread badge + notification polling.
    const unread = await request("GET", "/contact/thread/unread-count", { token: guestToken });
    assert.equal(unread.json.unreadCount, 1, unread.text);
    const notifications = await request("GET", "/notifications/guest-contact", { token: guestToken });
    assert.equal(notifications.json.unreadCount, 1, notifications.text);
    assert.ok(notifications.json.notifications[0].link.includes(`/contact/thread?ref=${reference}`));
    const anaNotificationId = notifications.json.notifications[0]._id;

    // Email alert: safe reference-only link, no reply text, no token.
    assert.equal(emails.length, 1, JSON.stringify(emails));
    assert.deepEqual(emails[0].to, ["ana@example.com"]);
    assert.ok(emails[0].text.includes(`https://fixhub.example/contact/thread?ref=${reference}`), emails[0].text);
    assert.ok(!emails[0].text.includes("SECRET-REPLY-TEXT"), "no reply content in email");
    assert.ok(!JSON.stringify(emails[0]).includes(guestToken), "no token in email");

    // Guest sees the admin reply, marks read, replies back.
    const seen = await request("GET", "/contact/thread", { token: guestToken });
    assert.equal(seen.json.conversation.messages.length, 2);
    assert.match(seen.json.conversation.messages[1].text, /SECRET-REPLY-TEXT/);
    const read = await request("PATCH", "/contact/thread/read", { token: guestToken, body: {} });
    assert.equal(read.json.unreadCount, 0);
    assert.equal(
      (await request("GET", "/contact/thread/unread-count", { token: guestToken })).json.unreadCount,
      0
    );
    const guestReply = await request("POST", "/contact/thread/messages", {
      token: guestToken,
      body: { message: "Salamat po! Smart 8 po, 128GB. Kailan po pwede dalhin?" }
    });
    assert.equal(guestReply.status, 201, guestReply.text);

    // Admin sees the guest reply with unread badge.
    const adminDetail = await request("GET", `/conversations/${conversationId}`, { token: admin });
    assert.equal(adminDetail.json.conversation.messages.length, 3);
    assert.equal(adminDetail.json.conversation.messages[2].senderRole, "customer");
    assert.equal(adminDetail.json.conversation.unreadCount, 1);

    // Cross-thread privacy: a second guest cannot reach Ana's thread.
    const ben = await request("POST", "/contact", {
      body: { name: "Ben", email: "ben@example.com", message: "Hello po, tanong lang sa LCD price." }
    });
    assert.equal(ben.status, 201, ben.text);
    const benToken = ben.json.guestAccessToken;
    const cross = await request(
      "GET",
      `/contact/thread?conversationId=${conversationId}`,
      { token: benToken }
    );
    assert.equal(cross.status, 404, cross.text);
    const benThread = await request("GET", "/contact/thread", { token: benToken });
    assert.equal(benThread.json.reference, ben.json.reference);
    assert.equal(benThread.json.conversation.messages.length, 1);
    const crossNotification = await request(
      "PATCH",
      `/notifications/guest-contact/${anaNotificationId}/read`,
      { token: benToken, body: {} }
    );
    assert.equal(crossNotification.status, 404, crossNotification.text);

    // Wrong proof and unknown reference: same generic 404.
    const wrongProof = await request("POST", "/contact/recover", {
      body: { reference, proof: "wrong@example.com" }
    });
    assert.equal(wrongProof.status, 404, wrongProof.text);
    const unknownRef = await request("POST", "/contact/recover", {
      body: { reference: "MSG-ZZZZZZZZ", proof: "ana@example.com" }
    });
    assert.equal(unknownRef.status, 404, unknownRef.text);
    assert.equal(wrongProof.json.message, unknownRef.json.message);

    // Recovery via +63 contact format rotates the token.
    const recovered = await request("POST", "/contact/recover", {
      body: { reference, proof: "+63 917 123 4567" }
    });
    assert.equal(recovered.status, 200, recovered.text);
    assert.notEqual(recovered.json.guestAccessToken, guestToken);
    assert.equal((await request("GET", "/contact/thread", { token: guestToken })).status, 401);
    let activeToken = recovered.json.guestAccessToken;
    assert.equal((await request("GET", "/contact/thread", { token: activeToken })).status, 200);

    // Guest revokes own link; recovery by email issues a fresh one.
    assert.equal(
      (await request("POST", "/contact/thread/revoke", { token: activeToken, body: {} })).status,
      200
    );
    assert.equal((await request("GET", "/contact/thread", { token: activeToken })).status, 401);
    const recovered2 = await request("POST", "/contact/recover", {
      body: { reference, proof: "ana@example.com" }
    });
    assert.equal(recovered2.status, 200, recovered2.text);
    activeToken = recovered2.json.guestAccessToken;

    // Admin revokes the guest link; existing thread still recoverable.
    const adminRevoke = await request(
      "POST",
      `/conversations/${conversationId}/guest-access/revoke`,
      { token: admin, body: {} }
    );
    assert.equal(adminRevoke.status, 200, adminRevoke.text);
    assert.equal(adminRevoke.json.conversation.guestAccess.hasPrivateLink, false);
    assert.equal((await request("GET", "/contact/thread", { token: activeToken })).status, 401);
    const recovered3 = await request("POST", "/contact/recover", {
      body: { reference, proof: "09171234567" }
    });
    assert.equal(recovered3.status, 200, recovered3.text);
    const finalThread = await request("GET", "/contact/thread", {
      token: recovered3.json.guestAccessToken
    });
    assert.equal(finalThread.json.conversation.messages.length, 3);

    // Recovery guessing is rate-limited per reference.
    let lastStatus = 0;
    for (let attempt = 0; attempt < 9; attempt += 1) {
      const guess = await request("POST", "/contact/recover", {
        body: { reference: ben.json.reference, proof: `guess${attempt}@example.com` }
      });
      lastStatus = guess.status;
    }
    assert.equal(lastStatus, 429, "9th recovery guess for one reference is rate-limited");
  } finally {
    child.kill("SIGTERM");
    mockResend.close();
  }
});

test("legacy contact message without a thread migrates on recovery", async () => {
  process.env.DATABASE_URL = "pg-mem://guest-contact-legacy";
  process.env.JWT_SECRET = "guest-contact-legacy-secret-123456";
  const { connectDB, closeDB } = await import("../src/config/db.js");
  const { env } = await import("../src/config/env.js");
  await connectDB(env.databaseUrl);
  try {
    const { ContactMessage } = await import("../src/models/ContactMessage.js");
    const { Conversation } = await import("../src/models/Conversation.js");
    const { recoverGuestContactThread } = await import("../src/controllers/contactController.js");
    await ContactMessage.create({
      name: "Legacy Guest",
      email: "legacy@example.com",
      contactNumber: "09179876543",
      reference: "MSG-LEGACY42",
      conversationId: "",
      message: "Hello po, follow up sa message ko dati.",
      status: "new"
    });

    const call = async (body) => {
      const result = { status: 200, json: null, error: null };
      const res = {
        status(code) { result.status = code; return this; },
        json(payload) { result.json = payload; return this; }
      };
      await recoverGuestContactThread({ body }, res, (error) => { result.error = error; });
      return result;
    };

    const wrong = await call({ reference: "MSG-LEGACY42", proof: "nope@example.com" });
    assert.equal(wrong.error?.statusCode || wrong.error?.status, 404);

    const ok = await call({ reference: "MSG-LEGACY42", proof: "09179876543" });
    assert.equal(ok.error, null);
    assert.ok(ok.json.guestAccessToken);
    const conversation = await Conversation.findOne({ contactReference: "MSG-LEGACY42" });
    assert.ok(conversation, "legacy message became an admin-visible thread");
    assert.equal(conversation.messages.length, 1);
    assert.match(conversation.messages[0].text, /follow up/);
    assert.equal(conversation.unread.admin, 1);
    const migrated = await ContactMessage.findOne({ reference: "MSG-LEGACY42" });
    assert.equal(migrated.conversationId, String(conversation._id));
  } finally {
    await closeDB();
  }
});
