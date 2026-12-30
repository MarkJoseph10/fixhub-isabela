// Regression: "nagbaback after login" in the native app. The initial
// /auth/me session check (12s timeout, sleeping Render server) could
// resolve AFTER a fresh login succeeded. Its 401 for the dead old
// token cleared the NEW token (AuthContext + 401 interceptor), so the
// first admin request bounced straight back to #/auth?session=expired.
// A stale success likewise overwrote the admin user with the old
// account and the guard sent them home.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (relative) => fs.readFileSync(path.join(repoDir, relative), "utf8");

test("401 handling only applies to the session that sent the request", async () => {
  const { shouldHandleUnauthorized } = await import(
    "../../frontend/src/utils/authSession.js"
  );
  // Same session: genuine expiry, clear + bounce.
  assert.equal(shouldHandleUnauthorized("old-token", "old-token"), true);
  assert.equal(shouldHandleUnauthorized("", ""), true);
  // Signed in again while the old request was in flight: ignore it.
  assert.equal(shouldHandleUnauthorized("old-token", "new-token"), false);
  assert.equal(shouldHandleUnauthorized("", "new-token"), false);
  // Logged out meanwhile: nothing left to clear or bounce.
  assert.equal(shouldHandleUnauthorized("old-token", ""), false);
});

test("interceptor tags requests with their token and skips /auth/me", () => {
  const client = read("frontend/src/api/client.js");
  assert.match(client, /config\.__fixhubAuthToken = token/);
  assert.match(client, /shouldHandleUnauthorized\(sentToken, getStoredAuthTokenSync\(\)\)/);
  assert.match(client, /clearStoredAuthToken\(sentToken\)/);
  assert.match(client, /forgot-password\|reset-password\|me/);
});

test("session check cannot overwrite or clear a newer sign-in", () => {
  const auth = read("frontend/src/context/AuthContext.jsx");
  assert.match(auth, /authEpochRef/);
  assert.match(auth, /authEpochRef\.current \+= 1/);
  assert.match(auth, /clearStoredAuthToken\(token\)/);
  // Login/register/social all funnel through the epoch-bumping helper.
  assert.equal((auth.match(/return applySession\(data\)/g) || []).length, 4);
});

test("token storage guards clears and never overwrites a fresh token", () => {
  const storage = read("frontend/src/utils/authStorage.js");
  assert.match(storage, /clearStoredAuthToken\(expectedToken\)/);
  assert.match(storage, /getStoredAuthTokenSync\(\) !== \(expectedToken \|\| ""\)/);
  assert.match(storage, /nativeWriteQueue/);
  // Hydrate re-checks localStorage after the async Preferences read.
  assert.match(storage, /const current = getStoredAuthTokenSync\(\);\s*\n\s*if \(current\)/);
});
