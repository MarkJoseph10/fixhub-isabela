// Regression tests for the Dec 30, 2026 full audit + bug hunt.
// Critical: realtime chat must not broadcast to every customer, and
// duplicate slashes must not bypass the repair-only 410 blocks.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";

process.env.NODE_ENV = "test";

let server;
let base;

before(async () => {
  const { createApp } = await import("../src/app.js");
  const { markRuntimeReady } = await import("../src/services/runtimeState.js");
  markRuntimeReady();
  server = createApp().listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test("duplicate slashes cannot bypass repair-only 410 blocks", async () => {
  for (const route of [
    "/api/users//seller/apply",
    "/api/users//seller/dashboard",
    "/api/users//wishlist",
    "/api/settings//checkout",
    "/api//products"
  ]) {
    const response = await fetch(`${base}${route}`, { method: "POST" });
    assert.equal(response.status, 410, route);
  }
});

test("realtime event for one customer does not reach another customer", async () => {
  const { registerRealtimeClient, publishRealtimeEvent } = await import(
    "../src/services/realtimeService.js"
  );

  function fakeRes() {
    return {
      writableEnded: false,
      chunks: [],
      status() {},
      setHeader() {},
      flushHeaders() {},
      write(chunk) {
        this.chunks.push(String(chunk));
      },
      end() {
        this.writableEnded = true;
      }
    };
  }

  const alice = fakeRes();
  const bob = fakeRes();
  const admin = fakeRes();
  const closeAlice = registerRealtimeClient({ userId: "alice", role: "customer", res: alice });
  const closeBob = registerRealtimeClient({ userId: "bob", role: "customer", res: bob });
  const closeAdmin = registerRealtimeClient({ userId: "mj", role: "admin", res: admin });

  try {
    publishRealtimeEvent({
      userId: "alice",
      role: "customer",
      event: "conversation.updated",
      data: { secret: "alice-only" }
    });
    assert.match(alice.chunks.join(""), /alice-only/);
    assert.doesNotMatch(bob.chunks.join(""), /alice-only/);
    assert.doesNotMatch(admin.chunks.join(""), /alice-only/);

    // Role-only recipients still broadcast to that role (admins).
    publishRealtimeEvent({ role: "admin", event: "repair.created", data: { note: "for-admins" } });
    assert.match(admin.chunks.join(""), /for-admins/);
    assert.doesNotMatch(alice.chunks.join(""), /for-admins/);
  } finally {
    closeAlice();
    closeBob();
    closeAdmin();
  }
});

test("token carries tokenVersion for session revocation", async () => {
  const jwt = (await import("jsonwebtoken")).default;
  const { createToken } = await import("../src/utils/createToken.js");
  const payload = jwt.verify(createToken("u1", "customer", "test-secret", 3), "test-secret");
  assert.equal(payload.tv, 3);
});
