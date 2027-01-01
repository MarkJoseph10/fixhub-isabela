import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const repoDir = path.dirname(new URL("..", import.meta.url).pathname.replace(/\/$/, ""));
const read = (relative) => fs.readFileSync(path.join(repoDir, relative), "utf8");

// MJ Jan 1: after install/update "walang nangyayari, hindi nagre-restart
// app at hindi literal nag-update". Root cause was a fire-and-forget
// ACTION_VIEW installer intent: no result, version read once on mount,
// and returning from the installer unconditionally fell back to
// Install-ready. These tests simulate old -> new, cancelled, failed,
// and surviving-old-process paths against the shared decision rule.
test("simulated old->new: success only on versionCode increase, restart rules", async () => {
  const { resolvePendingInstall } = await import("../../frontend/src/utils/updateFlow.js");
  const pending = {
    fromVersionCode: 21, fromVersionName: "1.2.9",
    targetVersionCode: 22, targetVersionName: "1.3.0", startedAt: 2000
  };
  // New process after update (Android killed the old one): updated,
  // already restarted, banner shows the new version.
  assert.deepEqual(
    resolvePendingInstall({ pending, currentVersionCode: 22, processStartedAt: 3000, sessionAlive: false }),
    { status: "updated", needsRestart: false, fromVersion: "1.2.9", versionName: "1.3.0" }
  );
  // Old process survived the install in memory: must relaunch.
  assert.equal(
    resolvePendingInstall({ pending, currentVersionCode: 22, processStartedAt: 1000, sessionAlive: false }).needsRestart,
    true
  );
  // After the forced relaunch the same check must not loop.
  assert.equal(
    resolvePendingInstall({
      pending, currentVersionCode: 22, processStartedAt: 1000,
      restartRequestedForVersionCode: 22, sessionAlive: false
    }).needsRestart,
    false
  );
  // Installer merely opened / still running: pending, never success.
  assert.equal(
    resolvePendingInstall({ pending, currentVersionCode: 21, processStartedAt: 1000, sessionAlive: true }).status,
    "pending"
  );
  // Cancelled in installer: session gone, version unchanged.
  assert.equal(
    resolvePendingInstall({ pending, currentVersionCode: 21, processStartedAt: 1000, sessionAlive: false }).status,
    "cancelled"
  );
  // Explicit aborted/failed result wins and is never success.
  assert.equal(resolvePendingInstall({ pending, currentVersionCode: 21, installResult: "cancelled" }).status, "cancelled");
  assert.equal(resolvePendingInstall({ pending, currentVersionCode: 21, installResult: "failed" }).status, "failed");
  // No pending install: nothing to report.
  assert.equal(resolvePendingInstall({ currentVersionCode: 22 }).status, "none");
  // Same version reinstalled is not an update.
  assert.notEqual(
    resolvePendingInstall({ pending, currentVersionCode: 21, processStartedAt: 3000, sessionAlive: true }).status,
    "updated"
  );
});

test("update flow: installing -> cancelled/failed retry, restarting, updated", async () => {
  const { backActionForUpdate, createUpdateState, reduceUpdateState } =
    await import("../../frontend/src/utils/updateFlow.js");
  let state = reduceUpdateState(createUpdateState(), {
    type: "downloaded", path: "/cache/updates/fixhub-1.3.0.apk", bytes: 1000, versionName: "1.3.0"
  });
  state = reduceUpdateState(state, { type: "installing", targetVersionCode: 22 });
  assert.equal(state.phase, "installing");
  assert.equal(state.targetVersionCode, 22);
  // Cancelled: back to Install-ready with plain notice, APK kept.
  state = reduceUpdateState(state, { type: "installCancelled" });
  assert.equal(state.phase, "ready");
  assert.match(state.notice, /not updated/);
  assert.equal(state.filePath, "/cache/updates/fixhub-1.3.0.apk", "retry keeps verified APK");
  // Failed: same retry path, no false success.
  state = reduceUpdateState(state, { type: "installing" });
  state = reduceUpdateState(state, { type: "installFailed", message: "Install did not finish" });
  assert.equal(state.phase, "ready");
  assert.match(state.notice, /did not finish/);
  // Verified update in surviving old process: restarting state.
  state = reduceUpdateState(state, { type: "installing" });
  state = reduceUpdateState(state, { type: "restarting", versionName: "1.3.0", fromVersion: "1.2.9" });
  assert.equal(state.phase, "restarting");
  assert.equal(backActionForUpdate({ phase: "restarting" }), "ignore");
  state = reduceUpdateState(state, { type: "updated", versionName: "1.3.0", fromVersion: "1.2.9" });
  assert.equal(state.phase, "updated");
  assert.equal(state.versionName, "1.3.0");
});

test("native updater: PackageInstaller result, persisted pending, restart, cache clear", () => {
  const plugin = read("frontend/android/app/src/main/java/com/fixhub/app/FixHubUpdaterPlugin.java");
  for (const needle of [
    "PackageInstaller.SessionParams.MODE_FULL_INSTALL",
    "session.commit(pendingIntent.getIntentSender())",
    "pendingFromCode", "pendingStartedAt", "PROCESS_STARTED_AT",
    "getInstallState", "ackInstallState", "restartApp",
    "finalizeUpdated", "finalizeInstallFailed",
    "clearDownloadedUpdates", "clearCache(true)",
    "FLAG_ACTIVITY_CLEAR_TASK", "Process.killProcess",
    "needsRestart", "justUpdatedTo", "lastSeenVersionCode",
    "wasUpdatedOverOlderBuild", "lastUpdateTime", "firstInstallTime"
  ]) {
    assert.ok(plugin.includes(needle), `plugin missing ${needle}`);
  }
  // The fire-and-forget installer intent that caused the bug is gone.
  assert.doesNotMatch(plugin, /Intent\.ACTION_VIEW/);
  const receiver = read("frontend/android/app/src/main/java/com/fixhub/app/InstallStatusReceiver.java");
  for (const needle of [
    "STATUS_PENDING_USER_ACTION", "STATUS_SUCCESS",
    "STATUS_FAILURE_ABORTED", "relaunchAndKill", "finalizeInstallFailed"
  ]) {
    assert.ok(receiver.includes(needle), `receiver missing ${needle}`);
  }
  assert.match(read("frontend/android/app/src/main/AndroidManifest.xml"), /InstallStatusReceiver/);
  // Stale shell guard on version change in the activity + JS cleanup.
  const main = read("frontend/android/app/src/main/java/com/fixhub/app/MainActivity.java");
  assert.match(main, /shellVersionCode/);
  assert.match(main, /clearCache\(true\)/);
  assert.match(main, /reload\(\)/);
  const mainJs = read("frontend/src/main.jsx");
  assert.match(mainJs, /getRegistrations\(\)/);
  assert.match(mainJs, /caches\.delete/);
  assert.match(read("frontend/public/sw.js"), /fixhub-shell-v9/);
});

test("prompt UI: updated banner, restart, cancelled notice, no false success", () => {
  const prompt = read("frontend/src/components/layout/NativeAppUpdatePrompt.jsx");
  assert.match(prompt, /FixHub updated to v/);
  assert.match(prompt, /Restarting FixHub/);
  assert.match(prompt, /getInstallState/);
  assert.match(prompt, /restartAppAfterUpdate/);
  assert.match(prompt, /checkInstallState/);
  assert.match(prompt, /installCancelled/);
  assert.match(prompt, /update\.notice/);
  // Installing state is shown before the native call, and the native
  // truth is polled while the installer session runs.
  assert.match(prompt, /dispatch\(\{ type: "installing" \}\);\s*\n\s*try \{/);
  assert.match(prompt, /setInterval\(\(\) => \{ checkInstallState\(\); \}, 2000\)/);
  const updater = read("frontend/src/utils/nativeUpdater.js");
  assert.match(updater, /export function getInstallState/);
  assert.match(updater, /export function restartAppAfterUpdate/);
});
