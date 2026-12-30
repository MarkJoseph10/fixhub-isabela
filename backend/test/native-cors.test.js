// Regression: Android Capacitor serves the bundled app from
// https://localhost (default androidScheme=https, hostname=localhost;
// iOS uses capacitor://localhost). Production CORS must allow those exact
// native origins or the login preflight is blocked in the WebView and the
// app shows "We couldn't reach the server" even while /api/health is ok.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";

process.env.NODE_ENV = "production";
process.env.JWT_SECRET = "test-only-jwt-secret-0123456789";
process.env.DATABASE_URL = "postgres://user:pass@db.example.com:5432/fixhub";
delete process.env.CLIENT_URL;
delete process.env.RENDER;
delete process.env.RENDER_EXTERNAL_URL;

let server;
let base;

before(async () => {
  const { createApp } = await import("../src/app.js");
  server = createApp().listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function preflightLogin(origin) {
  return fetch(`${base}/auth/login`, {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type,authorization"
    }
  });
}

test("production CORS allows exact Capacitor native origins for login", async () => {
  for (const origin of [
    "https://localhost",
    "http://localhost",
    "capacitor://localhost",
    "ionic://localhost"
  ]) {
    const response = await preflightLogin(origin);
    assert.equal(response.status, 204, origin);
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
  }
});

test("production CORS still rejects non-native origins", async () => {
  for (const origin of [
    "https://evil.example.com",
    "https://localhost.evil.example.com",
    "https://localhost:8443"
  ]) {
    const response = await preflightLogin(origin);
    assert.equal(response.status, 403, origin);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
  }
});
