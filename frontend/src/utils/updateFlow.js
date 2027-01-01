// Force-update state machine (MJ Jan 1 fix).
// Pure helpers so download progress, install-ready and Back behavior are
// testable without a phone. The popup must never hand the APK to an
// external browser: tapping Update stays in-app, shows Updating... with
// progress, then an Install button opens the system installer.
//
// Phases: idle -> downloading -> verifying -> ready -> installing
//         downloading -> confirmCancel -> downloading | cancelled
//         any active phase -> error (Retry resumes the partial file)
//         ready -> permission (unknown-apps guidance) -> ready
//         installing -> restarting (package versionCode increased in the
//           surviving old process) | updated (new process, banner)
//         installing -> ready + notice (installer cancelled/failed;
//           never a false success, Install can be retried)

export const UPDATE_PHASES = [
  "idle",
  "downloading",
  "confirmCancel",
  "verifying",
  "ready",
  "permission",
  "installing",
  "restarting",
  "updated",
  "cancelled",
  "error"
];

export function createUpdateState() {
  return {
    phase: "idle",
    bytesDownloaded: 0,
    totalBytes: 0,
    percent: 0,
    filePath: "",
    versionName: "",
    sha256: "",
    error: "",
    errorCode: "",
    notice: "",
    fromVersion: "",
    targetVersionCode: 0
  };
}

export function progressPercent(bytesDownloaded, totalBytes) {
  const done = Number(bytesDownloaded) || 0;
  const total = Number(totalBytes) || 0;
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.floor((done / total) * 100)));
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value <= 0) return "0 MB";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

// Reducer for plugin events + button actions. Unknown events are ignored
// so a late progress tick can never resurrect a finished download.
export function reduceUpdateState(state, event) {
  const current = state || createUpdateState();
  switch (event?.type) {
    case "start":
      return { ...createUpdateState(), phase: "downloading", totalBytes: Number(event.totalBytes) || 0 };
    case "progress": {
      if (!["downloading", "confirmCancel"].includes(current.phase)) return current;
      const bytesDownloaded = Number(event.bytesDownloaded) || 0;
      const totalBytes = Number(event.totalBytes) || current.totalBytes || 0;
      const percent = progressPercent(bytesDownloaded, totalBytes);
      return {
        ...current,
        bytesDownloaded,
        totalBytes,
        percent,
        phase: percent >= 100 && totalBytes > 0 ? "verifying" : current.phase
      };
    }
    case "downloaded":
      return {
        ...current,
        phase: "ready",
        bytesDownloaded: Number(event.bytes) || current.bytesDownloaded,
        totalBytes: Number(event.bytes) || current.totalBytes,
        percent: 100,
        filePath: String(event.path || ""),
        versionName: String(event.versionName || ""),
        sha256: String(event.sha256 || ""),
        error: "",
        errorCode: ""
      };
    case "requestCancel":
      return current.phase === "downloading" ? { ...current, phase: "confirmCancel" } : current;
    case "keepDownloading":
      return current.phase === "confirmCancel" ? { ...current, phase: "downloading" } : current;
    case "cancelled":
      // Partial file is kept natively, so Retry resumes instead of
      // restarting from zero.
      return { ...current, phase: "cancelled", error: "", errorCode: "" };
    case "installing":
      return ["ready", "permission"].includes(current.phase)
        ? {
            ...current,
            phase: "installing",
            error: "",
            errorCode: "",
            notice: "",
            targetVersionCode: Number(event.targetVersionCode) || current.targetVersionCode || 0
          }
        : current;
    case "needsPermission":
      return { ...current, phase: "permission", error: "", errorCode: "install-permission" };
    case "installReturned":
      // Back from the installer with the package version unchanged:
      // the install was cancelled there. This is NOT success - the
      // downloaded file stays ready so Install can be retried.
      return current.phase === "installing"
        ? { ...current, phase: "ready", notice: "Install was cancelled, so FixHub was not updated. Tap Install to try again." }
        : current;
    case "installCancelled":
    case "installFailed":
      // Native PackageInstaller reported aborted/failed (or the
      // session vanished with the version unchanged). Clear the
      // installing state, keep the verified APK for retry, and say
      // plainly that no update happened.
      return {
        ...current,
        phase: current.filePath ? "ready" : "idle",
        error: "",
        errorCode: "",
        notice:
          String(event.message || "") ||
          (event.type === "installCancelled"
            ? "Install was cancelled, so FixHub was not updated. Tap Install to try again."
            : "Install did not finish, so FixHub was not updated. Tap Install to try again.")
      };
    case "restarting":
      // Package versionCode increased but this old process survived:
      // native side clears stale caches and relaunches the app.
      return {
        ...current,
        phase: "restarting",
        notice: "",
        error: "",
        errorCode: "",
        fromVersion: String(event.fromVersion || current.fromVersion || ""),
        versionName: String(event.versionName || current.versionName || "")
      };
    case "updated":
      return {
        ...current,
        phase: "updated",
        notice: "",
        error: "",
        errorCode: "",
        fromVersion: String(event.fromVersion || current.fromVersion || ""),
        versionName: String(event.versionName || current.versionName || "")
      };
    case "error":
      return {
        ...current,
        phase: "error",
        error: String(event.message || "Update failed. Please try again."),
        errorCode: String(event.code || "")
      };
    case "reset":
      return createUpdateState();
    default:
      return current;
  }
}

export function isUpdateBusy(phase) {
  return ["downloading", "confirmCancel", "verifying", "installing", "restarting"].includes(phase);
}

// Decision mirror of the native pending-install check (the Java plugin
// is authoritative; this keeps the rule unit-testable). Success exists
// ONLY when the installed package versionCode actually increased past
// the version that started the install - opening the installer, or
// returning from it, is never success by itself.
// - updated + needsRestart: old process survived the install, so the
//   app must clear stale shell/cache and relaunch itself.
// - updated, no restart: this is already the new process.
// - cancelled/failed: installer aborted/failed, or its session is
//   gone with the version unchanged. Clear state, allow retry.
// - pending: installer may still be open; change nothing yet.
export function resolvePendingInstall({
  pending,
  currentVersionCode,
  processStartedAt,
  restartRequestedForVersionCode,
  installResult,
  sessionAlive
} = {}) {
  const current = Number(currentVersionCode) || 0;
  if (pending && current > (Number(pending.fromVersionCode) || 0)) {
    const oldProcessSurvived =
      Number(processStartedAt) > 0 &&
      Number(pending.startedAt) > 0 &&
      Number(processStartedAt) < Number(pending.startedAt);
    return {
      status: "updated",
      needsRestart: oldProcessSurvived && Number(restartRequestedForVersionCode) !== current,
      fromVersion: String(pending.fromVersionName || ""),
      versionName: String(pending.targetVersionName || "")
    };
  }
  if (installResult === "cancelled" || installResult === "failed") {
    return { status: installResult, needsRestart: false };
  }
  if (pending && sessionAlive === false) {
    return { status: "cancelled", needsRestart: false };
  }
  if (pending) return { status: "pending", needsRestart: false };
  return { status: "none", needsRestart: false };
}

// What the hardware Back button does while the update popup is up.
// There is no Later/dismiss path (MJ Jan 1 force policy): Back exits
// only before the update starts (idle/cancelled/error). During
// download it asks to confirm cancel, never exits. Once downloaded it
// is Install only (Back is ignored).
export function backActionForUpdate({ phase }) {
  if (phase === "downloading") return "confirm-cancel";
  if (phase === "confirmCancel") return "keep-downloading";
  if (["verifying", "installing", "restarting", "ready", "permission"].includes(phase)) return "ignore";
  // idle / cancelled / error: nothing in flight, Back exits the app.
  return "exit";
}

export function updateErrorHint(errorCode, message) {
  const text = String(message || "");
  if (errorCode === "storage" || /space|storage/i.test(text)) {
    return "Not enough storage. Free up space on the phone, then tap Retry. The partial download is kept.";
  }
  if (errorCode === "checksum" || /checksum|hash|corrupt/i.test(text)) {
    return "The downloaded file did not match the official FixHub file, so it was deleted. Tap Retry to download it again.";
  }
  if (errorCode === "network" || /network|timed out|connection|host/i.test(text)) {
    return "Connection was interrupted. Tap Retry to resume the download where it stopped.";
  }
  return "Tap Retry to resume. If it keeps failing, check your connection and free storage.";
}
