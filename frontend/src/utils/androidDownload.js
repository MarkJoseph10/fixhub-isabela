import { resolveApiOrigin } from "../api/baseUrl";

export const DEFAULT_ANDROID_DOWNLOAD_FILENAME = "fixhub-release.apk";
export const ANDROID_APP_VERSION = "1.1.5";
export const ANDROID_APK_SIZE = "11 MB";

export function resolveAndroidDownloadUrl(settings) {
  const configuredUrl = String(settings?.mobileApp?.androidUpdateUrl || "").trim();
  if (configuredUrl) return configuredUrl;
  // Permanent hosting: APK committed in this repo at
  // backend/public/downloads/fixhub-release.apk (built by the
  // build-apk GitHub Action), served by the API. No expiring links.
  return `${resolveApiOrigin()}/downloads/${DEFAULT_ANDROID_DOWNLOAD_FILENAME}`;
}
