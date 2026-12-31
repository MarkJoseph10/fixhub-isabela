import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawn } from "node:child_process";

const repoDir = path.dirname(new URL("..", import.meta.url).pathname.replace(/\/$/, ""));
const read = (relative) => fs.readFileSync(path.join(repoDir, relative), "utf8");

test("version gate: old blocked, current/newer allowed, unknown never locked out", async () => {
  const { compareVersions, isForceUpdateRequired, isUpdateAvailable, isValidVersion } =
    await import("../../frontend/src/utils/appVersion.js");
  assert.equal(isForceUpdateRequired("1.1.9", "1.2.0"), true);
  assert.equal(isForceUpdateRequired("1.1.4", "1.2.0"), true);
  assert.equal(isForceUpdateRequired("1.2.0", "1.2.0"), false, "current build passes");
  assert.equal(isForceUpdateRequired("1.2.1", "1.2.0"), false);
  assert.equal(isForceUpdateRequired("2.0.0", "1.2.0"), false);
  // API down / incomplete settings: no false lockout.
  assert.equal(isForceUpdateRequired("", "1.2.0"), false);
  assert.equal(isForceUpdateRequired("1.1.0", ""), false);
  assert.equal(isForceUpdateRequired("unknown", "1.2.0"), false);
  assert.equal(isForceUpdateRequired("1.1.0", "latest"), false);
  assert.equal(isUpdateAvailable("1.2.0", "1.3.0"), true);
  assert.equal(isUpdateAvailable("1.3.0", "1.3.0"), false);
  assert.equal(compareVersions("1.10.0", "1.9.9"), 1);
  assert.equal(isValidVersion("1.2.0"), true);
  assert.equal(isValidVersion("v1.2"), false);
});

test("force popup UI: only Update or Back-exit, no close/later/continue", () => {
  const prompt = read("frontend/src/components/layout/NativeAppUpdatePrompt.jsx");
  assert.match(prompt, /Update required/);
  assert.match(prompt, /isForceUpdateRequired\(currentVersion, minimumVersion\)/);
  assert.match(prompt, /window\.__fixhubForceUpdate = true/);
  assert.match(prompt, /addListener\("backButton"/);
  assert.match(prompt, /CapacitorApp\.exitApp\(\)/);
  assert.match(prompt, /Browser\.open\(\{ url: updateUrl \}\)/);
  assert.match(prompt, /Press Back to exit the app/);
  // Close X and Later exist only outside force mode.
  assert.match(prompt, /\{!forceUpdate \? \(/);
  const back = read("frontend/src/components/layout/NativeBackButtonHandler.jsx");
  assert.match(back, /__fixhubForceUpdate[\s\S]{0,80}exitApp/);
  const banner = read("frontend/src/components/layout/WebUpdateBanner.jsx");
  assert.match(banner, /A newer FixHub version is ready/);
  assert.match(banner, /window\.location\.reload\(\)/);
  const settings = read("frontend/src/pages/admin/SettingsPage.jsx");
  assert.match(settings, /Minimum supported version/);
  assert.match(settings, /blocking/);
  // Defaults: minimum equals the current release in both layers, so a
  // cached/offline settings snapshot still gates old builds and the
  // current build passes.
  assert.match(read("backend/src/services/storeSettingsService.js"), /androidMinimumVersion: "1\.2\.0"/);
  assert.match(read("frontend/src/context/StoreSettingsContext.jsx"), /androidMinimumVersion: "1\.2\.0"/);
});

test("admin settings API: minimum/latest validated, public payload exposes gate", async () => {
  const port = 5417;
  const child = spawn("node", ["src/server.js"], {
    cwd: path.join(repoDir, "backend"),
    env: {
      ...process.env,
      PORT: String(port),
      DATABASE_URL: "pg-mem://force-update",
      JWT_SECRET: "test-secret-force-update",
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
    const pub = await request("GET", "/settings/public");
    assert.equal(pub.status, 200, pub.text);
    assert.equal(pub.json.mobileApp.androidMinimumVersion, "1.2.0");
    assert.equal(pub.json.mobileApp.androidLatestVersion, "1.2.1");

    const login = await request("POST", "/auth/login", {
      body: { email: "admin@example.com", password: "AdminPass123" }
    });
    assert.equal(login.status, 200, login.text);
    const token = login.json.token;

    const badFormat = await request("PUT", "/settings", {
      token,
      body: { mobileApp: { androidMinimumVersion: "latest" } }
    });
    assert.equal(badFormat.status, 400, badFormat.text);

    const aboveLatest = await request("PUT", "/settings", {
      token,
      body: { mobileApp: { androidLatestVersion: "1.2.0", androidMinimumVersion: "1.3.0" } }
    });
    assert.equal(aboveLatest.status, 400, aboveLatest.text);

    const ok = await request("PUT", "/settings", {
      token,
      body: { mobileApp: { androidLatestVersion: "1.3.0", androidMinimumVersion: "1.2.0" } }
    });
    assert.equal(ok.status, 200, ok.text);
    const pubAfter = await request("GET", "/settings/public");
    assert.equal(pubAfter.json.mobileApp.androidLatestVersion, "1.3.0");
    assert.equal(pubAfter.json.mobileApp.androidMinimumVersion, "1.2.0");
  } finally {
    child.kill("SIGTERM");
  }
});
