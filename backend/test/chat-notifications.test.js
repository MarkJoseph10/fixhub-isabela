// Chat + notifications both ways (MJ Jan 1, 2027): customer chat was
// not reaching admin, admin chat was not reaching the customer, only
// notes worked, notifications did not work, and customer pictures did
// not arrive. Root causes covered here: guest repairs had no chat
// identity at all, admin could not start a thread, guest notifications
// had no recipient, and picture upload 500'd without Cloudinary env.
// pg-mem double only, no secrets, Cloudinary deliberately unconfigured.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import test from "node:test";

process.env.NODE_ENV = "test";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=",
  "base64"
);

async function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

test("guest + account chat, pictures, unread, notifications, realtime", async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: "pg-mem://fixhub-chat-test",
      JWT_SECRET: "chat-test-secret-chat-test-secret-123456",
      CLIENT_URL: "http://localhost:5173",
      ADMIN_NAME: "Chat Admin",
      ADMIN_EMAIL: "chat-admin@example.com",
      ADMIN_PASSWORD: "AdminPass123",
      SEED_SAMPLE_DATA: "",
      CLOUDINARY_URL: "",
      CLOUDINARY_CLOUD_NAME: "",
      CLOUDINARY_API_KEY: "",
      CLOUDINARY_API_SECRET: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let childLog = "";
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });

  const request = async (method, route, { token, body, form } = {}) => {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: {
        ...(form ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: form || (body === undefined ? undefined : JSON.stringify(body))
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* binary */ }
    return { status: response.status, json, text, headers: response.headers };
  };
  const pngForm = (fields, filename = "unit.png") => {
    const form = new FormData();
    Object.entries(fields).forEach(([k, v]) => form.set(k, v));
    form.append("attachments", new Blob([PNG_1X1], { type: "image/png" }), filename);
    return form;
  };

  try {
    let healthy = false;
    for (let i = 0; i < 60 && !healthy; i += 1) {
      try { healthy = (await request("GET", "/health")).json?.status === "ok"; } catch { /* boot */ }
      if (!healthy) await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(healthy, true, childLog);

    const admin = (await request("POST", "/auth/login", {
      body: { email: "chat-admin@example.com", password: "AdminPass123" }
    })).json.token;
    assert.ok(admin);

    // --- Guest booking WITH picture (no Cloudinary configured) ---
    const guest = await request("POST", "/repairs/public", {
      form: pngForm({
        name: "Guest Juan",
        deviceType: "phone",
        brand: "Infinix",
        model: "Smart 8",
        issueDescription: "Cracked LCD",
        contactNumber: "09171234567"
      })
    });
    assert.equal(guest.status, 201, guest.text);
    assert.ok(guest.json.guestToken, "booking issues a guest chat token");
    const guestToken = guest.json.guestToken;
    const requestNumber = guest.json.requestNumber;

    const adminRepairs = await request("GET", "/repairs?limit=100", { token: admin });
    const guestRepair = adminRepairs.json.repairRequests.find((r) => r.requestNumber === requestNumber);
    assert.ok(guestRepair, "guest repair in admin list");
    const bookingPhoto = guestRepair.attachments.reportedIssue[0];
    assert.ok(bookingPhoto?.url?.startsWith("/api/media/"), `booking picture stored: ${bookingPhoto?.url}`);

    // Signed media serves; unsigned does not.
    const mediaOk = await fetch(`http://127.0.0.1:${port}${bookingPhoto.url}`);
    assert.equal(mediaOk.status, 200);
    assert.match(mediaOk.headers.get("content-type"), /image\/png/);
    const mediaUnsigned = await fetch(`http://127.0.0.1:${port}${bookingPhoto.url.split("?")[0]}`);
    assert.equal(mediaUnsigned.status, 404);

    // --- Guest sends chat text + picture; admin receives both ---
    const guestMsg = await request("POST", "/conversations/guest/messages", {
      token: guestToken,
      form: pngForm({ message: "Hello, here is my unit" })
    });
    assert.equal(guestMsg.status, 201, guestMsg.text);
    assert.equal(guestMsg.json.conversation.messages.length, 1);
    assert.equal(guestMsg.json.conversation.messages[0].attachments.length, 1);
    assert.equal(guestMsg.json.conversation.isGuest, true);

    const adminInbox = await request("GET", "/conversations", { token: admin });
    const thread = adminInbox.json.conversations.find(
      (c) => c.repairRequest?.requestNumber === requestNumber
    );
    assert.ok(thread, "admin inbox shows guest thread");
    assert.equal(thread.unreadCount, 1, "admin unread badge count");
    assert.equal(thread.customer.name, "Guest Juan");
    assert.equal(thread.repairRequest.contactNumber, "09171234567", "admin sees contact for Call button");

    const adminUnread = await request("GET", "/conversations/unread-count", { token: admin });
    assert.ok(adminUnread.json.unreadCount >= 1);
    const adminNotifs = await request("GET", "/notifications?limit=20", { token: admin });
    assert.ok(
      adminNotifs.json.notifications.some((n) => n.data?.conversationId === thread._id && !n.readAt),
      "admin chat notification created"
    );
    assert.ok(adminNotifs.json.unreadCount >= 1);

    // Admin opens + marks read: unread and chat notification clear.
    const adminRead = await request("PATCH", `/conversations/${thread._id}/read`, { token: admin });
    assert.equal(adminRead.status, 200, adminRead.text);
    assert.equal(adminRead.json.conversation.unreadCount, 0);
    const adminNotifsAfter = await request("GET", "/notifications?limit=20", { token: admin });
    assert.equal(
      adminNotifsAfter.json.notifications.some((n) => n.data?.conversationId === thread._id && !n.readAt),
      false,
      "reading thread clears its chat notification"
    );

    // --- Admin replies with picture; guest receives unread + alert ---
    const adminReply = await request("POST", `/conversations/${thread._id}/messages`, {
      token: admin,
      form: pngForm({ message: "We received your unit, checking now" }, "shop.png")
    });
    assert.equal(adminReply.status, 201, adminReply.text);

    const guestView = await request("GET", "/conversations/guest", { token: guestToken });
    assert.equal(guestView.status, 200, guestView.text);
    assert.equal(guestView.json.unreadCount, 1, "guest unread count");
    assert.equal(guestView.json.conversation.messages.length, 2);
    const adminPhoto = guestView.json.conversation.messages[1].attachments[0];
    assert.ok(adminPhoto.url.startsWith("/api/media/"), "admin picture reaches guest");
    assert.equal(JSON.stringify(guestView.json).includes("09171234567"), false, "no contact leak to guest");

    const guestNotifs = await request("GET", "/notifications/guest", { token: guestToken });
    assert.equal(guestNotifs.status, 200, guestNotifs.text);
    assert.ok(guestNotifs.json.unreadCount >= 1, "guest notification created");
    assert.ok(guestNotifs.json.notifications[0].link.includes("/track-repair"));

    const guestRead = await request("PATCH", "/conversations/guest/read", { token: guestToken });
    assert.equal(guestRead.json.unreadCount, 0);
    const guestNotifsAfter = await request("GET", "/notifications/guest", { token: guestToken });
    assert.equal(
      guestNotifsAfter.json.notifications.some((n) => n.data?.conversationId === thread._id && !n.readAt),
      false,
      "guest reading chat clears chat notification"
    );

    // Track re-issues token + chat summary; wrong contact gets 404.
    const tracked = await request("POST", "/repairs/track", {
      body: { requestNumber, contactNumber: "0917 123 4567" }
    });
    assert.equal(tracked.status, 200, tracked.text);
    assert.ok(tracked.json.guestToken);
    assert.equal(tracked.json.chat.unreadCount, 0);
    const wrongTrack = await request("POST", "/repairs/track", {
      body: { requestNumber, contactNumber: "09170000000" }
    });
    assert.equal(wrongTrack.status, 404);

    // --- Admin starts chat first on a fresh guest repair ---
    const guest2 = await request("POST", "/repairs/public", {
      body: {
        name: "Guest Maria", deviceType: "laptop", brand: "Asus", model: "Vivobook",
        issueDescription: "Keyboard not working", contactNumber: "09998887777"
      }
    });
    assert.equal(guest2.status, 201, guest2.text);
    const repairs2 = await request("GET", "/repairs?limit=100", { token: admin });
    const repair2 = repairs2.json.repairRequests.find((r) => r.requestNumber === guest2.json.requestNumber);
    const adminOpen = await request("POST", "/conversations", {
      token: admin,
      body: { repairRequestId: repair2._id, createIfMissing: true }
    });
    assert.equal(adminOpen.status, 200, adminOpen.text);
    assert.ok(adminOpen.json.conversation?._id, "admin can start a thread");
    const adminFirst = await request("POST", `/conversations/${adminOpen.json.conversation._id}/messages`, {
      token: admin,
      body: { message: "Hello, we got your booking. Please bring the charger too." }
    });
    assert.equal(adminFirst.status, 201, adminFirst.text);
    const guest2View = await request("GET", "/conversations/guest", { token: guest2.json.guestToken });
    assert.equal(guest2View.json.unreadCount, 1, "admin-first message reaches guest");

    // Guest token cannot touch another repair's notifications.
    const guest2Notifs = await request("GET", "/notifications/guest", { token: guest2.json.guestToken });
    const foreign = guestNotifs.json.notifications[0];
    if (foreign) {
      const cross = await request("PATCH", `/notifications/guest/${foreign._id}/read`, {
        token: guest2.json.guestToken
      });
      assert.equal(cross.status, 404, "guest IDOR blocked");
    }
    assert.ok(guest2Notifs.json.notifications.every((n) => n.data?.repairId !== guestRepair._id));

    // --- Signed-in customer both ways ---
    const customer = (await request("POST", "/auth/register", {
      body: {
        firstName: "Chat", lastName: "Customer", contact: "chat-customer@example.com",
        password: "Customer123", birthDate: "2000-01-15", gender: "prefer_not_to_say"
      }
    })).json.token;
    const otherCustomer = (await request("POST", "/auth/register", {
      body: {
        firstName: "Other", lastName: "Customer", contact: "other-customer@example.com",
        password: "Customer123", birthDate: "2000-01-15", gender: "prefer_not_to_say"
      }
    })).json.token;
    assert.ok(customer && otherCustomer);

    const custRepair = await request("POST", "/repairs", {
      token: customer,
      body: {
        deviceType: "phone", brand: "Poco", model: "X5",
        issueDescription: "Battery drains", contactNumber: "09181234567"
      }
    });
    assert.equal(custRepair.status, 201, custRepair.text);
    const custRepairId = custRepair.json.repairRequest._id;
    const custOpen = await request("POST", "/conversations", {
      token: customer,
      body: { repairRequestId: custRepairId, createIfMissing: true }
    });
    const custThreadId = custOpen.json.conversation._id;
    const custMsg = await request("POST", `/conversations/${custThreadId}/messages`, {
      token: customer,
      form: pngForm({ message: "Picture of the battery swelling" })
    });
    assert.equal(custMsg.status, 201, custMsg.text);

    // Other customer cannot read or reply (IDOR).
    const foreignRead = await request("GET", `/conversations/${custThreadId}`, { token: otherCustomer });
    assert.equal(foreignRead.status, 403);
    const foreignSend = await request("POST", `/conversations/${custThreadId}/messages`, {
      token: otherCustomer,
      body: { message: "hi" }
    });
    assert.equal(foreignSend.status, 403);
    const noAuth = await request("GET", "/conversations");
    assert.equal(noAuth.status, 401);
    const guestOnAccount = await request("GET", "/conversations", { token: guestToken });
    assert.equal(guestOnAccount.status, 401, "guest token is not an account token");

    const adminReply2 = await request("POST", `/conversations/${custThreadId}/messages`, {
      token: admin,
      body: { message: "Please stop charging it, bring it in today." }
    });
    assert.equal(adminReply2.status, 201, adminReply2.text);
    const custUnread = await request("GET", "/conversations/unread-count", { token: customer });
    assert.equal(custUnread.json.unreadCount, 1);
    const custNotifs = await request("GET", "/notifications?limit=20", { token: customer });
    assert.ok(custNotifs.json.notifications.some((n) => n.data?.conversationId === custThreadId && !n.readAt));
    const custRead = await request("PATCH", `/conversations/${custThreadId}/read`, { token: customer });
    assert.equal(custRead.json.conversation.unreadCount, 0);

    // --- Invalid + oversize picture ---
    const badForm = new FormData();
    badForm.set("message", "fake picture");
    badForm.append("attachments", new Blob(["not an image"], { type: "image/png" }), "fake.png");
    const bad = await request("POST", "/conversations/guest/messages", { token: guestToken, form: badForm });
    assert.equal(bad.status, 400, bad.text);

    const bigForm = new FormData();
    bigForm.set("message", "big picture");
    const big = Buffer.concat([PNG_1X1, Buffer.alloc(11 * 1024 * 1024)]);
    bigForm.append("attachments", new Blob([big], { type: "image/png" }), "big.png");
    const oversize = await request("POST", "/conversations/guest/messages", { token: guestToken, form: bigForm });
    assert.equal(oversize.status, 413, oversize.text);

    // --- Guest realtime: admin message arrives over SSE, no refresh ---
    const ticket = await request("POST", "/realtime/guest-ticket", { token: guestToken });
    assert.equal(ticket.status, 200, ticket.text);
    const streamResponse = await fetch(
      `${base}/realtime/stream?ticket=${encodeURIComponent(ticket.json.ticket)}`
    );
    assert.equal(streamResponse.status, 200);
    const reader = streamResponse.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const waitForEvent = (async () => {
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        if (buffer.includes("conversation.updated") && buffer.includes("Realtime hello")) return true;
      }
      return false;
    })();
    await new Promise((r) => setTimeout(r, 300));
    const realtimeSend = await request("POST", `/conversations/${thread._id}/messages`, {
      token: admin,
      body: { message: "Realtime hello" }
    });
    assert.equal(realtimeSend.status, 201, realtimeSend.text);
    assert.equal(await waitForEvent, true, `guest SSE received admin message: ${buffer.slice(0, 300)}`);
    await reader.cancel().catch(() => {});

    // Notes stay separate: public note is not a chat message.
    const publicInfo = await request("PATCH", `/repairs/${guestRepair._id}/public-info`, {
      token: admin,
      body: { publicNote: "Waiting for LCD part" }
    });
    assert.equal(publicInfo.status, 200, publicInfo.text);
    const guestAfterNote = await request("GET", "/conversations/guest", { token: guestToken });
    assert.equal(
      guestAfterNote.json.conversation.messages.some((m) => m.text.includes("Waiting for LCD part")),
      false,
      "public note does not become a chat message"
    );
    const trackedNote = await request("POST", "/repairs/track", {
      body: { requestNumber, contactNumber: "09171234567" }
    });
    assert.equal(trackedNote.json.repairRequest.publicNote, "Waiting for LCD part");
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      child.once("exit", resolve);
      setTimeout(() => { child.kill("SIGKILL"); resolve(); }, 3000);
    });
  }
});
