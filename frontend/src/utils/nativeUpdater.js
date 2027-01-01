import { Capacitor, registerPlugin } from "@capacitor/core";

// Local native plugin (frontend/android/.../FixHubUpdaterPlugin.java).
// Downloads the APK inside the app with progress + resume, verifies
// SHA-256 and the APK package/version, then opens the Android system
// installer. Never external-browser: a Custom Tab cannot download/install
// the APK and Back from it just exits, which was the Jan 1 bug.
const FixHubUpdater = registerPlugin("FixHubUpdater");

export function isNativeUpdaterAvailable() {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("FixHubUpdater");
}

// The official APK metadata (size + SHA-256) lives next to the APK on
// the API: /downloads/fixhub-release.json. Only derived for our own
// download path; a custom update URL still gets package/version
// verification natively, just no pinned hash.
export function resolveApkMetadataUrl(updateUrl) {
  try {
    const url = new URL(String(updateUrl || ""));
    if (url.pathname.endsWith("/downloads/fixhub-release.apk")) {
      url.pathname = url.pathname.replace(/fixhub-release\.apk$/, "fixhub-release.json");
      url.search = "";
      return url.toString();
    }
  } catch {
    // Not an absolute URL; no metadata.
  }
  return "";
}

export async function fetchApkMetadata(updateUrl) {
  const metadataUrl = resolveApkMetadataUrl(updateUrl);
  if (!metadataUrl) return {};
  try {
    const response = await fetch(metadataUrl, { cache: "no-store" });
    if (!response.ok) return {};
    const data = await response.json();
    return {
      sha256: /^[a-f0-9]{64}$/i.test(String(data?.sha256 || "")) ? String(data.sha256).toLowerCase() : "",
      size: Number(data?.size) > 0 ? Number(data.size) : 0
    };
  } catch {
    return {};
  }
}

export async function downloadUpdateInApp({ url, version, sha256, size, onProgress }) {
  let handle = null;
  if (onProgress) {
    handle = await FixHubUpdater.addListener("downloadProgress", onProgress);
  }
  try {
    return await FixHubUpdater.downloadUpdate({
      url,
      version: String(version || ""),
      sha256: String(sha256 || ""),
      size: Number(size) || 0
    });
  } finally {
    if (handle) await handle.remove().catch(() => {});
  }
}

export function cancelUpdateDownload() {
  return FixHubUpdater.cancelDownload();
}

export function checkDownloadedUpdate({ version, sha256 }) {
  return FixHubUpdater.checkDownloaded({
    version: String(version || ""),
    sha256: String(sha256 || "")
  });
}

export function installDownloadedUpdate(path) {
  return FixHubUpdater.installUpdate({ path: String(path || "") });
}

export function openInstallPermissionSettings() {
  return FixHubUpdater.openInstallSettings();
}

// Pending-install truth from the native side: "updated" only when the
// installed package versionCode increased past the build that started
// the install, "cancelled"/"failed" when the installer aborted or its
// session vanished unchanged, "pending" while it may still be open.
// needsRestart=true means this old process survived the install and
// must relaunch so the new shell/code actually runs.
export function getInstallState() {
  return FixHubUpdater.getInstallState();
}

export function ackInstallState() {
  return FixHubUpdater.ackInstallState();
}

// Clear stale WebView/cache state and relaunch the app process.
export function restartAppAfterUpdate() {
  return FixHubUpdater.restartApp();
}
