export const DEFAULT_ANDROID_DOWNLOAD_FILENAME = "fixhub-release.apk";
export const ANDROID_APP_VERSION = "1.1.4";
export const ANDROID_APK_SIZE = "11 MB";

export function resolveAndroidDownloadUrl(settings) {
  const configuredUrl = String(settings?.mobileApp?.androidUpdateUrl || "").trim();
  if (configuredUrl) return configuredUrl;
  // Direct APK file (v1.1.4, 11 MB), verified real APK bytes.
  // Same APK is in frontend/public/downloads/ for same-origin serving
  // once binary push is available.
  return "https://muse.ai/files/1327463673786327/1188881770546845/zh0ab6xvw1ns8dsbeudy4777/FixHub-v1.1.4.apk";
}
