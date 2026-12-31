import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

// Guest repair session: a public booking has no account, so chat and
// notifications for that repair are reached with a signed token issued
// only after the customer proves request number + contact number (the
// same proof as public tracking) or right after booking. The token is
// scoped to exactly one repair; it can never open another repair, an
// account, or any admin route.
export const GUEST_REPAIR_SCOPE = "repair-guest";

export function issueGuestRepairToken(repairRequest) {
  return jwt.sign(
    {
      scope: GUEST_REPAIR_SCOPE,
      repairId: String(repairRequest._id),
      requestNumber: repairRequest.requestNumber || ""
    },
    env.jwtSecret,
    { expiresIn: "30d" }
  );
}

export function verifyGuestRepairToken(token) {
  if (!token || typeof token !== "string") {
    return null;
  }
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    if (payload.scope !== GUEST_REPAIR_SCOPE || !payload.repairId) {
      return null;
    }
    return {
      repairId: String(payload.repairId),
      requestNumber: String(payload.requestNumber || "")
    };
  } catch {
    return null;
  }
}
