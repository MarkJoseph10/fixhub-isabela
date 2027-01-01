import crypto from "node:crypto";

// Secure guest contact thread access (MJ bug Jan 1, 2027: a guest sent
// the contact form, MJ replied in Admin Messages, and the guest had no
// way to see or answer the reply because they have no account).
//
// The guest gets a reference (MSG-...) plus a private access token.
// Only the SHA-256 hash of the token is stored on the conversation, so
// a database leak does not hand out working links. The token expires,
// can be revoked (guest, admin, or automatically when recovery issues
// a replacement), and opens exactly one conversation and nothing else:
// no account, no other thread, no admin route.
//
// Recovery for a lost/expired link (and for guest threads created
// before this fix, which have a reference + email/contact but no
// token): reference + the email or contact number given on the form,
// rate-limited at the route. Recovery rotates the token, so any old
// private link stops working.

export const GUEST_CONTACT_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000;

// Unambiguous alphabet (no 0/O/1/I/L) so a reference read aloud or
// copied from a screenshot still works.
const REFERENCE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateContactReference() {
  const bytes = crypto.randomBytes(8);
  let suffix = "";
  for (const byte of bytes) {
    suffix += REFERENCE_ALPHABET[byte % REFERENCE_ALPHABET.length];
  }
  return `MSG-${suffix}`;
}

export function normalizeContactReference(value = "") {
  return String(value || "").trim().toUpperCase().replace(/\s+/g, "");
}

export function hashGuestContactToken(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

// Issue (or rotate) the private access token for one conversation.
// The caller saves the conversation; the plaintext is returned once
// and never stored.
export function issueGuestContactToken(conversation, now = new Date()) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + GUEST_CONTACT_TOKEN_TTL_MS);
  conversation.guestAccessTokenHash = hashGuestContactToken(token);
  conversation.guestAccessTokenIssuedAt = now;
  conversation.guestAccessTokenExpiresAt = expiresAt;
  conversation.guestAccessTokenRevokedAt = null;
  return { token, expiresAt };
}

export function revokeGuestContactToken(conversation, now = new Date()) {
  conversation.guestAccessTokenRevokedAt = now;
}

export function isGuestContactTokenActive(conversation, now = new Date()) {
  if (!conversation?.guestAccessTokenHash || conversation.guestAccessTokenRevokedAt) {
    return false;
  }
  const expiresAt = conversation.guestAccessTokenExpiresAt
    ? new Date(conversation.guestAccessTokenExpiresAt).getTime()
    : 0;
  return Number.isFinite(expiresAt) && expiresAt > now.getTime();
}

export function verifyGuestContactToken(conversation, token, now = new Date()) {
  if (!token || typeof token !== "string" || !isGuestContactTokenActive(conversation, now)) {
    return false;
  }
  const expected = Buffer.from(String(conversation.guestAccessTokenHash), "hex");
  const actual = Buffer.from(hashGuestContactToken(token), "hex");
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// Phone proof compares digits only, with PH +63 / 63 normalized to the
// local 0 form, so "0917 123 4567" and "+639171234567" are the same.
export function normalizeContactProof(value = "") {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("63") && digits.length === 12) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

// Proof is the email OR the contact number from the original form.
// An empty stored value never matches, so a thread with no contact
// number cannot be recovered with a blank/short guess.
export function guestContactProofMatches({ guestEmail = "", guestContact = "" } = {}, proof = {}) {
  const email = String(proof.email || "").trim().toLowerCase();
  const contact = normalizeContactProof(proof.contact || proof.contactNumber || "");
  // Single-field proof from the recovery form: "@" means email.
  const single = String(proof.proof || "").trim();
  const singleEmail = single.includes("@") ? single.toLowerCase() : "";
  const singleContact = single && !single.includes("@") ? normalizeContactProof(single) : "";

  const storedEmail = String(guestEmail || "").trim().toLowerCase();
  const storedContact = normalizeContactProof(guestContact);
  if (storedEmail && ((email && email === storedEmail) || (singleEmail && singleEmail === storedEmail))) {
    return true;
  }
  if (
    storedContact.length >= 7
    && ((contact.length >= 7 && contact === storedContact)
      || (singleContact.length >= 7 && singleContact === storedContact))
  ) {
    return true;
  }
  return false;
}

// Thread page path. The reference is safe to share (it only names the
// thread); the token rides in the URL fragment, which browsers never
// send to the server, so it stays out of server/proxy logs. The page
// saves it on the device and strips it from the address bar.
export function guestContactThreadPath(reference) {
  const ref = normalizeContactReference(reference);
  return ref ? `/contact/thread?ref=${encodeURIComponent(ref)}` : "/contact/thread";
}

export function guestContactAccessPath(reference, token) {
  const base = guestContactThreadPath(reference);
  return token ? `${base}#t=${encodeURIComponent(token)}` : base;
}
