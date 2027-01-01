// App version gate helpers (force update, MJ Jan 1).
// Policy (MJ Jan 1, "bakit may Later, dapat ma-force update sila"):
// ANY installed version below the latest release is blocked with a
// non-dismissible "Update required" popup - Update only, or Back to
// exit. There is no Later/close/Escape path and no recommend mode.
// Pure functions so the gate is testable without a device.
export function compareVersions(left = "", right = "") {
  const parse = (value) =>
    String(value || "")
      .trim()
      .split(".")
      .map((part) => {
        const number = Number.parseInt(part, 10);
        return Number.isFinite(number) && number >= 0 ? number : 0;
      });
  const leftParts = parse(left);
  const rightParts = parse(right);
  const length = Math.max(leftParts.length, rightParts.length);
  for (let index = 0; index < length; index += 1) {
    const diff = (leftParts[index] || 0) - (rightParts[index] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export function isValidVersion(value) {
  return /^\d+(\.\d+){0,3}$/.test(String(value || "").trim());
}

// The version a phone must reach to keep using the app. Force policy:
// the effective minimum IS the latest release, so a stored minimum
// below the latest (e.g. the old DB row latest 1.2.6 / minimum 1.2.0)
// can never re-open a Later path for below-latest builds. The stored
// minimum is only a fallback when the latest value itself is missing
// or invalid; when neither is a real version there is no gate at all
// (API down / incomplete settings must never false-lock anyone).
export function effectiveMinimumVersion(latestVersion, minimumVersion) {
  if (isValidVersion(latestVersion)) return String(latestVersion).trim();
  if (isValidVersion(minimumVersion)) return String(minimumVersion).trim();
  return "";
}

// Blocked only when the current version and the gate are both real:
// an unknown current version or blank/invalid latest+minimum never
// locks anyone out. The current latest build always passes.
export function isForceUpdateRequired(currentVersion, latestVersion, minimumVersion) {
  const gate = effectiveMinimumVersion(latestVersion, minimumVersion);
  if (!isValidVersion(currentVersion) || !gate) return false;
  return compareVersions(currentVersion, gate) < 0;
}

export function isUpdateAvailable(currentVersion, latestVersion) {
  if (!isValidVersion(currentVersion) || !isValidVersion(latestVersion)) return false;
  return compareVersions(currentVersion, latestVersion) < 0;
}
