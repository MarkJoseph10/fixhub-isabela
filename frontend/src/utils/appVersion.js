// App version gate helpers (force update, MJ Jan 1).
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

// Blocked only when both versions are real: an unknown current version
// or a blank/invalid minimum never locks anyone out (no false lockout
// when the API is down or settings are incomplete).
export function isForceUpdateRequired(currentVersion, minimumVersion) {
  if (!isValidVersion(currentVersion) || !isValidVersion(minimumVersion)) return false;
  return compareVersions(currentVersion, minimumVersion) < 0;
}

export function isUpdateAvailable(currentVersion, latestVersion) {
  if (!isValidVersion(currentVersion) || !isValidVersion(latestVersion)) return false;
  return compareVersions(currentVersion, latestVersion) < 0;
}
