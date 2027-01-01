import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawn } from "node:child_process";

const repoDir = path.dirname(new URL("..", import.meta.url).pathname.replace(/\/$/, ""));
const read = (relative) => fs.readFileSync(path.join(repoDir, relative), "utf8");

test("contact page UI: guest fields, reference, honest error", () => {
  const page = read("frontend/src/pages/store/ContactPage.jsx");
  for (const marker of ["Contact number (optional)", "Request number if booked", "Reference:", "Your message was not sent", "View replies", "Continue conversation", "Copy private link"]) {
    assert.ok(page.includes(marker), marker);
  }
});

test("guest contact -> admin inbox + notification + reply; invalid/spam rejected", async () => {
  const port = 5419;
  const child = spawn("node", ["src/server.js"], {
    cwd: path.join(repoDir, "backend"),
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: "pg-mem://contact-form",
      JWT_SECRET: "test-secret-contact",
      ADMIN_EMAIL: "admin@example.com",
      ADMIN_PASSWORD: "AdminPass123",
      NODE_ENV: "test"
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  const base = `http://127.0.0.1:${port}/api`;
  async function request(method, route, { token, body } = {}) {
    const response = await fetch(base + route, {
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
  }
  try {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      try {
        const health = await fetch(`${base}/health`);
        if (health.ok) break;
      } catch { /* not up yet */ }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const login = await request("POST", "/auth/login", {
      body: { email: "admin@example.com", password: "AdminPass123" }
    });
    const admin = login.json.token;

    // Invalid + spam are rejected, never fake success.
    const badEmail = await request("POST", "/contact", {
      body: { name: "Ana", email: "not-an-email", message: "Hello FixHub, question po." }
    });
    assert.equal(badEmail.status, 400, badEmail.text);
    const honeypot = await request("POST", "/contact", {
      body: { name: "Bot", email: "bot@example.com", message: "Buy followers now please", website: "http://spam.example" }
    });
    assert.equal(honeypot.status, 400, honeypot.text);
    const badRequestNumber = await request("POST", "/contact", {
      body: { name: "Ana", email: "ana@example.com", message: "Follow up po sa repair ko.", requestNumber: "RPR-NOPE99" }
    });
    assert.equal(badRequestNumber.status, 400, badRequestNumber.text);
    assert.match(badRequestNumber.json.message, /request number was not found/i);

    // Guest booking first so a valid request number can link.
    const booking = await request("POST", "/repairs/public", {
      body: {
        name: "Ana Guest", deviceType: "phone", brand: "Infinix", model: "Smart 8",
        issueDescription: "Cracked LCD", contactNumber: "09171234567"
      }
    });
    assert.ok(booking.json.requestNumber, booking.text);

    const sent = await request("POST", "/contact", {
      body: {
        name: "Ana Guest", email: "ana@example.com", contactNumber: "09171234567",
        requestNumber: booking.json.requestNumber,
        message: "Hello po, follow up lang sa LCD repair ko. Salamat!"
      }
    });
    assert.equal(sent.status, 201, sent.text);
    assert.match(sent.json.reference, /^MSG-[A-Z2-9]{8}$/);
    assert.ok(sent.json.conversationId);

    // Visible in Admin Messages with unread badge + guest details.
    const inbox = await request("GET", "/conversations", { token: admin });
    const thread = inbox.json.conversations.find((c) => c._id === sent.json.conversationId);
    assert.ok(thread, "contact conversation in admin inbox");
    assert.equal(thread.unreadCount, 1);
    assert.equal(thread.customer.name, "Ana Guest");
    assert.equal(thread.customer.email, "ana@example.com");
    assert.equal(thread.guestContact, "09171234567");
    assert.equal(thread.contactReference, sent.json.reference);
    assert.equal(thread.repairRequest.requestNumber, booking.json.requestNumber);
    assert.match(thread.lastMessagePreview, /follow up/);

    const unread = await request("GET", "/conversations/unread-count", { token: admin });
    assert.ok((unread.json.unreadCount ?? unread.json.count ?? 0) >= 1, unread.text);

    const notifications = await request("GET", "/notifications", { token: admin });
    const list = notifications.json.notifications || notifications.json || [];
    assert.ok(
      list.some((n) => n.type === "contact_message" && String(n.link).includes(sent.json.conversationId)),
      `admin notification: ${notifications.text.slice(0, 300)}`
    );

    // Admin reply lands in the same thread.
    const reply = await request("POST", `/conversations/${sent.json.conversationId}/messages`, {
      token: admin,
      body: { message: "Hello Ana, na-check na po namin. I-update namin kayo dito." }
    });
    assert.equal(reply.status, 201, reply.text);
    const detail = await request("GET", `/conversations/${sent.json.conversationId}`, { token: admin });
    assert.equal(detail.json.conversation.messages.length, 2);
    assert.equal(detail.json.conversation.messages[1].senderRole, "admin");

    // Plain contact (no repair) also reaches admin as contact context.
    const plain = await request("POST", "/contact", {
      body: { name: "Ben", email: "ben@example.com", message: "Magkano po battery replacement?" }
    });
    assert.equal(plain.status, 201, plain.text);
    const inbox2 = await request("GET", "/conversations", { token: admin });
    const plainThread = inbox2.json.conversations.find((c) => c._id === plain.json.conversationId);
    assert.equal(plainThread.contextType, "contact");
    assert.equal(plainThread.isGuest, true);
    assert.equal(plainThread.customer.presence.label, "Contact form");
  } finally {
    child.kill("SIGTERM");
  }
});
