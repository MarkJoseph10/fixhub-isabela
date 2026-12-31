import { resolveApiOrigin } from "../api/baseUrl";

export const DEFAULT_ANDROID_DOWNLOAD_FILENAME = "fixhub-release.apk";
export const ANDROID_APP_VERSION = "1.2.3";
export const ANDROID_APK_SIZE = "11 MB";

export function resolveAndroidDownloadUrl(settings) {
  const configuredUrl = String(settings?.mobileApp?.androidUpdateUrl || "").trim();

  if (configuredUrl) {
    return configuredUrl;
  }

  // Permanent hosting: APK stored as base64 parts in this repo
  // (backend/public/downloads/apk-parts), decoded and served by the API.
  // No expiring links.
  return `${resolveApiOrigin()}/downloads/${DEFAULT_ANDROID_DOWNLOAD_FILENAME}`;
}
