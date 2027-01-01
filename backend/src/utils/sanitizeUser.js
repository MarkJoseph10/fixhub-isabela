// Central user serialization guard: credential material and private
// payout/push data must never leave the API, no matter which handler
// returns a user document.
const PRIVATE_USER_FIELDS = [
  "password",
  "passwordResetToken",
  "passwordResetExpiresAt",
  "pushTokens",
  "googleId",
  "facebookId"
];

const PRIVATE_PAYOUT_FIELDS = [
  "gcashNumber",
  "bankName",
  "bankAccountName",
  "bankAccountNumber"
];

function toPlain(value) {
  if (!value) {
    return value;
  }
  return typeof value.toObject === "function" ? value.toObject() : { ...value };
}

export function sanitizeSellerProfile(sellerProfile) {
  if (!sellerProfile) {
    return sellerProfile || null;
  }
  const plain = toPlain(sellerProfile);
  delete plain.payoutDetails;
  return plain;
}

export function sanitizeSellerApplication(sellerApplication) {
  if (!sellerApplication) {
    return sellerApplication || null;
  }
  const plain = toPlain(sellerApplication);
  for (const field of PRIVATE_PAYOUT_FIELDS) {
    delete plain[field];
  }
  return plain;
}

export function sanitizeUserForResponse(user) {
  if (!user) {
    return user;
  }
  const plain = toPlain(user);
  for (const field of PRIVATE_USER_FIELDS) {
    delete plain[field];
  }
  if (plain.sellerProfile) {
    plain.sellerProfile = sanitizeSellerProfile(plain.sellerProfile);
  }
  if (plain.sellerApplication) {
    plain.sellerApplication = sanitizeSellerApplication(plain.sellerApplication);
  }
  if (plain.technicianProfile) {
    delete plain.technicianProfile.inviteTokenHash;
  }
  return plain;
}

// User toJSON transform: defense in depth so even a handler that
// returns a raw user document (or a populated owner/customer) cannot
// leak private fields.
export function stripPrivateUserFields(_doc, ret) {
  for (const field of PRIVATE_USER_FIELDS) {
    delete ret[field];
  }
  if (ret.sellerProfile) {
    delete ret.sellerProfile.payoutDetails;
  }
  if (ret.technicianProfile) {
    delete ret.technicianProfile.inviteTokenHash;
  }
  if (ret.sellerApplication) {
    for (const field of PRIVATE_PAYOUT_FIELDS) {
      delete ret.sellerApplication[field];
    }
  }
  return ret;
}
