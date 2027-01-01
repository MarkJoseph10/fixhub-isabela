import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawn } from "node:child_process";

const repoDir = path.dirname(new URL("..", import.meta.url).pathname.replace(/\/$/, ""));
const read = (relative) => fs.readFileSync(path.join(repoDir, relative), "utf8");

test("version gate: ANY below-latest blocked, current passes, unknown never locked out", async () => {
  const { compareVersions, effectiveMinimumVersion, isForceUpdateRequired, isUpdateAvailable, isValidVersion } =
    await import("../../frontend/src/utils/appVersion.js");
  // MJ Jan 1 force policy: latest 1.2.7, stored minimum still 1.2.0.
  // Every below-latest build is blocked - 1.2.0-1.2.6 no longer get Later.
  for (const old of ["1.1.4", "1.1.9", "1.2.0", "1.2.1", "1.2.5", "1.2.6"]) {
    assert.equal(isForceUpdateRequired(old, "1.2.7", "1.2.0"), true, `${old} blocked`);
  }
  assert.equal(isForceUpdateRequired("1.2.7", "1.2.7", "1.2.0"), false, "current latest passes");
  assert.equal(isForceUpdateRequired("1.2.8", "1.2.7", "1.2.0"), false, "newer passes");
  assert.equal(isForceUpdateRequired("2.0.0", "1.2.7", "1.2.7"), false);
  // Effective minimum is the latest; stored lower minimum is ignored.
  assert.equal(effectiveMinimumVersion("1.2.7", "1.2.0"), "1.2.7");
  assert.equal(effectiveMinimumVersion("", "1.2.0"), "1.2.0", "minimum fallback only if latest missing");
  assert.equal(effectiveMinimumVersion("latest", "1.2.0"), "1.2.0");
  assert.equal(effectiveMinimumVersion("", ""), "");
  assert.equal(effectiveMinimumVersion("latest", "nope"), "");
  // API down / invalid settings: no false lockout, current or old.
  assert.equal(isForceUpdateRequired("1.2.7", "", ""), false);
  assert.equal(isForceUpdateRequired("1.2.0", "", ""), false);
  assert.equal(isForceUpdateRequired("1.2.0", "latest", "nope"), false);
  assert.equal(isForceUpdateRequired("", "1.2.7", "1.2.7"), false);
  assert.equal(isForceUpdateRequired("unknown", "1.2.7", "1.2.7"), false);
  assert.equal(isUpdateAvailable("1.2.0", "1.3.0"), true);
  assert.equal(isUpdateAvailable("1.3.0", "1.3.0"), false);
  assert.equal(compareVersions("1.10.0", "1.9.9"), 1);
  assert.equal(isValidVersion("1.2.0"), true);
  assert.equal(isValidVersion("v1.2"), false);
});

test("force popup UI: in-app Updating progress then Install, never external browser", () => {
  const prompt = read("frontend/src/components/layout/NativeAppUpdatePrompt.jsx");
  assert.match(prompt, /Update required/);
  assert.match(prompt, /Updating\.\.\./);
  assert.match(prompt, /Install ready/);
  assert.match(prompt, /role="progressbar"/);
  assert.match(prompt, /downloadUpdateInApp/);
  assert.match(prompt, /installDownloadedUpdate/);
  assert.match(prompt, /openInstallPermissionSettings/);
  assert.match(prompt, /isForceUpdateRequired\(currentVersion, latestVersion, minimumVersion\)/);
  // No Later anywhere: no dismiss button, no close X, Escape blocked,
  // and the gate only applies on verified live settings (API down /
  // offline / browser-PWA never locked).
  assert.doesNotMatch(prompt, />\s*Later\s*</);
  assert.doesNotMatch(prompt, /dismissRecommend|Maybe later|fixhub-dismissed-update/);
  assert.match(prompt, /settingsVerified/);
  assert.match(prompt, /event\.key === "Escape"/);
  assert.match(prompt, /Capacitor\.isNativePlatform\(\) \|\| Boolean\(previewVersion\)/);
  assert.match(prompt, /window\.__fixhubForceUpdate = true/);
  assert.match(prompt, /addListener\("backButton"/);
  assert.match(prompt, /backActionForUpdate/);
  assert.match(prompt, /Press Back to exit the app/);
  // Jan 1 bug: Browser.open() Custom Tab cannot download/install an APK
  // and Back from it exits. It must never come back for updates.
  assert.doesNotMatch(prompt, /Browser\.open/);
  assert.doesNotMatch(read("frontend/src/utils/nativeUpdater.js"), /Browser\.open/);
  // Single Back owner: shared handler yields to the popup, never exits
  // or navigates underneath it.
  const back = read("frontend/src/components/layout/NativeBackButtonHandler.jsx");
  assert.match(back, /__fixhubUpdatePopup[\s\S]{0,200}return;/);
  assert.doesNotMatch(back, /__fixhubForceUpdate[\s\S]{0,80}exitApp/);
  // Native plugin: resumable download, hash + package/version verify,
  // PackageInstaller session install, unknown-apps settings.
  const plugin = read("frontend/android/app/src/main/java/com/fixhub/app/FixHubUpdaterPlugin.java");
  for (const needle of ["downloadProgress", "Range", "bytes=", "SHA-256", "getPackageArchiveInfo",
    "PackageInstaller", "getInstallState", "restartApp", "ACTION_MANAGE_UNKNOWN_APP_SOURCES", "canRequestPackageInstalls",
    "Not enough storage", "cancelDownload", "checkDownloaded"]) {
    assert.ok(plugin.includes(needle), `plugin missing ${needle}`);
  }
  assert.match(read("frontend/android/app/src/main/AndroidManifest.xml"), /REQUEST_INSTALL_PACKAGES/);
  assert.match(read("frontend/android/app/src/main/java/com/fixhub/app/MainActivity.java"), /registerPlugin\(FixHubUpdaterPlugin\.class\)/);
  // Version bump for the fixed build; latest and minimum are the same.
  assert.match(read("frontend/android/app/build.gradle"), /versionCode 25/);
  assert.match(read("frontend/android/app/build.gradle"), /versionName "1\.3\.3"/);
  assert.match(read("backend/src/services/storeSettingsService.js"), /androidLatestVersion: "1\.3\.3"/);
  assert.match(read("frontend/src/context/StoreSettingsContext.jsx"), /androidLatestVersion: "1\.3\.3"/);
  const banner = read("frontend/src/components/layout/WebUpdateBanner.jsx");
  assert.match(banner, /A newer FixHub version is ready/);
  assert.match(banner, /window\.location\.reload\(\)/);
  const settings = read("frontend/src/pages/admin/SettingsPage.jsx");
  assert.match(settings, /Minimum supported version/);
  assert.match(settings, /blocking/);
  // Defaults: minimum equals latest (= current release) in both layers,
  // so the current build passes even on fallback settings.
  assert.match(read("backend/src/services/storeSettingsService.js"), /androidMinimumVersion: "1\.3\.3"/);
  assert.match(read("frontend/src/context/StoreSettingsContext.jsx"), /androidMinimumVersion: "1\.3\.3"/);
  // Admin form: minimum follows latest, warning when set below latest.
  assert.match(settings, /minimumBelowLatest/);
  assert.match(settings, /no Later/);
});

test("server effective minimum = latest: old DB row cannot keep Later open", async () => {
  const { effectiveMobileAppVersions, serializePublicStoreSettings } =
    await import("../src/services/storeSettingsService.js");
  // Live DB row before this fix: latest 1.2.6 / minimum 1.2.0.
  assert.deepEqual(
    effectiveMobileAppVersions({ androidLatestVersion: "1.2.6", androidMinimumVersion: "1.2.0" }),
    { androidLatestVersion: "1.3.3", androidMinimumVersion: "1.3.3" },
    "shipped release wins and minimum is forced to it"
  );
  assert.deepEqual(
    effectiveMobileAppVersions({ androidLatestVersion: "1.3.0", androidMinimumVersion: "1.2.0" }),
    { androidLatestVersion: "1.3.3", androidMinimumVersion: "1.3.3" }
  );
  // Invalid/blank stored values fall back to shipped defaults: the
  // current build is never false-locked by a bad row.
  assert.deepEqual(
    effectiveMobileAppVersions({ androidLatestVersion: "latest", androidMinimumVersion: "" }),
    { androidLatestVersion: "1.3.3", androidMinimumVersion: "1.3.3" }
  );
  assert.deepEqual(effectiveMobileAppVersions({}), {
    androidLatestVersion: "1.3.3",
    androidMinimumVersion: "1.3.3"
  });
  const pub = serializePublicStoreSettings({
    mobileApp: { androidLatestVersion: "1.2.6", androidMinimumVersion: "1.2.0" }
  });
  assert.equal(pub.mobileApp.androidLatestVersion, "1.3.3");
  assert.equal(pub.mobileApp.androidMinimumVersion, "1.3.3", "old installed builds gate on this minimum");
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
    assert.equal(pub.json.mobileApp.androidMinimumVersion, "1.3.3");
    assert.equal(pub.json.mobileApp.androidLatestVersion, "1.3.3");

    // In-app updater contract: metadata pins size+SHA-256 of the exact
    // served bytes, and Range resumes a partial download (206).
    const metaRes = await fetch(`http://127.0.0.1:${port}/downloads/fixhub-release.json`);
    assert.equal(metaRes.status, 200);
    const meta = await metaRes.json();
    assert.ok(meta.size > 1_000_000, "apk size pinned");
    assert.match(meta.sha256, /^[a-f0-9]{64}$/);
    const rangeRes = await fetch(`http://127.0.0.1:${port}/downloads/fixhub-release.apk`, {
      headers: { Range: "bytes=100-199" }
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get("content-range"), `bytes 100-199/${meta.size}`);
    assert.equal(rangeRes.headers.get("x-apk-sha256"), meta.sha256);
    assert.equal((await rangeRes.arrayBuffer()).byteLength, 100);
    const tailRes = await fetch(`http://127.0.0.1:${port}/downloads/fixhub-release.apk`, {
      headers: { Range: `bytes=${meta.size - 10}-` }
    });
    assert.equal(tailRes.status, 206);
    assert.equal((await tailRes.arrayBuffer()).byteLength, 10);
    const badRange = await fetch(`http://127.0.0.1:${port}/downloads/fixhub-release.apk`, {
      headers: { Range: `bytes=${meta.size + 5}-` }
    });
    assert.equal(badRange.status, 416);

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

    // A lower minimum is raised to the latest on save (force policy):
    // it can never re-open a Later path for below-latest builds.
    const ok = await request("PUT", "/settings", {
      token,
      body: { mobileApp: { androidLatestVersion: "1.3.0", androidMinimumVersion: "1.2.0" } }
    });
    assert.equal(ok.status, 200, ok.text);
    const pubAfter = await request("GET", "/settings/public");
    assert.equal(pubAfter.json.mobileApp.androidLatestVersion, "1.3.3");
    assert.equal(pubAfter.json.mobileApp.androidMinimumVersion, "1.3.3", "minimum forced to latest");

    // Raising only the latest drags the minimum with it.
    const raiseLatest = await request("PUT", "/settings", {
      token,
      body: { mobileApp: { androidLatestVersion: "1.4.0" } }
    });
    assert.equal(raiseLatest.status, 200, raiseLatest.text);
    const pubRaised = await request("GET", "/settings/public");
    assert.equal(pubRaised.json.mobileApp.androidLatestVersion, "1.4.0");
    assert.equal(pubRaised.json.mobileApp.androidMinimumVersion, "1.4.0");
  } finally {
    child.kill("SIGTERM");
  }
});

test("update flow: mock progress to Install, cancel/resume, error, Back matrix", async () => {
  const {
    backActionForUpdate, createUpdateState, formatBytes, progressPercent, reduceUpdateState
  } = await import("../../frontend/src/utils/updateFlow.js");
  assert.equal(progressPercent(50, 200), 25);
  assert.equal(progressPercent(999, 200), 100);
  assert.equal(progressPercent(10, 0), 0);
  assert.equal(formatBytes(11_200_000), "10.7 MB");

  // Mock native download: progress events -> verifying -> Install ready
  // -> system installer -> user cancels there -> Install ready again.
  let state = reduceUpdateState(createUpdateState(), { type: "start", totalBytes: 1000 });
  assert.equal(state.phase, "downloading");
  state = reduceUpdateState(state, { type: "progress", bytesDownloaded: 600, totalBytes: 1000 });
  assert.equal(state.percent, 60);
  state = reduceUpdateState(state, { type: "progress", bytesDownloaded: 1000, totalBytes: 1000 });
  assert.equal(state.phase, "verifying");
  // Late progress ticks cannot resurrect a finished download.
  state = reduceUpdateState(state, { type: "progress", bytesDownloaded: 10, totalBytes: 1000 });
  assert.equal(state.phase, "verifying");
  state = reduceUpdateState(state, { type: "downloaded", path: "/cache/updates/fixhub-1.2.3.apk", bytes: 1000, versionName: "1.2.3", sha256: "a".repeat(64) });
  assert.equal(state.phase, "ready");
  assert.equal(state.percent, 100);
  state = reduceUpdateState(state, { type: "installing" });
  assert.equal(state.phase, "installing");
  state = reduceUpdateState(state, { type: "installReturned" });
  assert.equal(state.phase, "ready", "installer cancel returns to Install");
  assert.match(state.notice, /was cancelled.*not updated/, "cancel is never shown as success");

  // Unknown-apps permission guidance, then Install again.
  state = reduceUpdateState(state, { type: "needsPermission" });
  assert.equal(state.phase, "permission");
  state = reduceUpdateState(state, { type: "downloaded", path: state.filePath, bytes: 1000, versionName: "1.2.3" });
  assert.equal(state.phase, "ready");

  // Cancel confirm keeps partial progress for resume; error keeps it too.
  let paused = reduceUpdateState(createUpdateState(), { type: "start", totalBytes: 1000 });
  paused = reduceUpdateState(paused, { type: "progress", bytesDownloaded: 370, totalBytes: 1000 });
  paused = reduceUpdateState(paused, { type: "requestCancel" });
  assert.equal(paused.phase, "confirmCancel");
  paused = reduceUpdateState(paused, { type: "keepDownloading" });
  assert.equal(paused.phase, "downloading");
  paused = reduceUpdateState(paused, { type: "requestCancel" });
  paused = reduceUpdateState(paused, { type: "cancelled" });
  assert.equal(paused.phase, "cancelled");
  assert.equal(paused.percent, 37, "partial kept for resume");
  const failed = reduceUpdateState(paused, { type: "error", code: "network", message: "Connection interrupted" });
  assert.equal(failed.phase, "error");
  assert.equal(failed.percent, 37);

  // Back: exits only before start; downloading confirms cancel;
  // downloaded is Install only. There is no dismiss/Later action.
  assert.equal(backActionForUpdate({ forceUpdate: true, phase: "idle" }), "exit");
  assert.equal(backActionForUpdate({ forceUpdate: true, phase: "cancelled" }), "exit");
  assert.equal(backActionForUpdate({ forceUpdate: true, phase: "error" }), "exit");
  assert.equal(backActionForUpdate({ forceUpdate: true, phase: "downloading" }), "confirm-cancel");
  assert.equal(backActionForUpdate({ forceUpdate: true, phase: "confirmCancel" }), "keep-downloading");
  assert.equal(backActionForUpdate({ forceUpdate: true, phase: "verifying" }), "ignore");
  assert.equal(backActionForUpdate({ forceUpdate: true, phase: "ready" }), "ignore");
  assert.equal(backActionForUpdate({ forceUpdate: true, phase: "permission" }), "ignore");
  assert.equal(backActionForUpdate({ forceUpdate: true, phase: "installing" }), "ignore");
  for (const phase of ["idle", "cancelled", "error", "downloading", "confirmCancel", "verifying", "ready", "permission", "installing"]) {
    assert.notEqual(backActionForUpdate({ phase }), "dismiss", `no dismiss in ${phase}`);
  }
});

test("apk metadata url derivation only for the official download path", async () => {
  const { resolveApkMetadataUrl } = await import("../../frontend/src/utils/nativeUpdater.js");
  assert.equal(
    resolveApkMetadataUrl("https://api.example.com/downloads/fixhub-release.apk"),
    "https://api.example.com/downloads/fixhub-release.json"
  );
  assert.equal(resolveApkMetadataUrl("https://example.com/other.apk"), "");
  assert.equal(resolveApkMetadataUrl(""), "");
});
