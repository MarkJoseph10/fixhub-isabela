import jwt from "jsonwebtoken";
import { User } from "../models/User.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { normalizeSellerSuspensionState } from "../utils/sellerDiscipline.js";
import { verifyGuestRepairToken } from "../services/guestRepairToken.js";
import { Conversation } from "../models/Conversation.js";
import {
  hashGuestContactToken,
  verifyGuestContactToken
} from "../services/guestContactAccess.js";

function resolveToken(req) {
  const authHeader = req.headers.authorization || "";

  // Bearer header only. Tokens are never accepted from the URL query
  // string, where they would end up in server/proxy logs. The realtime
  // SSE stream uses a short-lived one-time ticket instead (see
  // realtimeService).
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.split(" ")[1];
  }

  return null;
}

export async function protect(req, _, next) {
  const token = resolveToken(req);

  if (!token) {
    next(new ApiError(401, "Authentication required"));
    return;
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    const user = await User.findById(payload.userId).select("-password");

    if (!user) {
      next(new ApiError(401, "User not found"));
      return;
    }

    // Password change/reset bumps tokenVersion, killing old sessions.
    if (Number(payload.tv || 0) !== Number(user.tokenVersion || 0)) {
      next(new ApiError(401, "Session expired. Please sign in again."));
      return;
    }

    if (normalizeSellerSuspensionState(user)) {
      await user.save();
    }

    if (user.role === "technician" && user.technicianProfile?.isActive === false) {
      next(new ApiError(403, "This technician account is deactivated. Contact Admin."));
      return;
    }

    // Last-activity for the Admin Users counts: one quiet write at
    // most every 15 minutes per signed-in user, never blocking.
    const lastActive = user.presence?.lastActiveAt || user.lastLoginAt;
    if (!lastActive || Date.now() - new Date(lastActive).getTime() > 15 * 60 * 1000) {
      User.updateOne({ _id: user._id }, { $set: { "presence.lastActiveAt": new Date() } }).catch(() => {});
    }

    req.user = user;
    next();
  } catch {
    next(new ApiError(401, "Invalid or expired token"));
  }
}

export async function optionalAuth(req, _, next) {
  const token = resolveToken(req);

  if (!token) {
    next();
    return;
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    const user = await User.findById(payload.userId).select("-password");

    if (user && Number(payload.tv || 0) === Number(user.tokenVersion || 0)) {
      if (normalizeSellerSuspensionState(user)) {
        await user.save();
      }
      req.user = user;
    }
  } catch {
    req.user = null;
  }

  next();
}

export function authorize(...roles) {
  return (req, _, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      next(new ApiError(403, "You do not have permission to perform this action"));
      return;
    }

    if (req.user.role === "technician" && req.user.technicianProfile?.isActive === false) {
      next(new ApiError(403, "This technician account is deactivated. Contact Admin."));
      return;
    }

    if (req.user.role === "seller" && req.user.sellerProfile?.isActive === false) {
      const discipline = req.user.sellerProfile?.discipline;
      if (discipline?.currentStage === "terminated" || discipline?.terminatedAt) {
        next(new ApiError(403, "Seller access has been terminated"));
        return;
      }

      if (discipline?.suspendedUntil) {
        next(new ApiError(403, `Seller access is suspended until ${new Date(discipline.suspendedUntil).toLocaleString("en-PH")}`));
        return;
      }

      next(new ApiError(403, "Seller access is currently suspended"));
      return;
    }

    next();
  };
}

// Guest repair chat/notifications: Bearer guest token scoped to one
// repair (issued by request number + contact proof). Account tokens
// and guest tokens are never interchangeable.
export function protectGuestRepair(req, _, next) {
  const identity = verifyGuestRepairToken(resolveToken(req));
  if (!identity) {
    next(new ApiError(401, "Please check your repair status again to open chat"));
    return;
  }
  req.guestRepair = identity;
  next();
}

// Guest contact thread: Bearer private access token issued at contact
// submit (or by reference + email/contact recovery). Only its hash is
// stored; expiry/revocation are checked on every request. The token
// opens exactly the one conversation it was issued for. Account JWTs
// and guest repair tokens never match a stored contact-token hash.
export async function protectGuestContact(req, _, next) {
  const token = resolveToken(req);
  if (!token) {
    next(new ApiError(401, "Open your private conversation link, or recover it with your reference and email/contact number."));
    return;
  }
  try {
    const conversation = await Conversation.findOne({
      guestAccessTokenHash: hashGuestContactToken(token)
    });
    if (!conversation || !verifyGuestContactToken(conversation, token)) {
      next(new ApiError(401, "This private link is expired or no longer works. Recover your conversation with your reference and email/contact number."));
      return;
    }
    // A token for thread A must never be usable to name thread B.
    const namedId = String(req.query?.conversationId || req.body?.conversationId || "").trim();
    if (namedId && namedId !== String(conversation._id)) {
      next(new ApiError(404, "Conversation not found"));
      return;
    }
    req.guestContact = {
      conversationId: String(conversation._id),
      reference: conversation.contactReference || ""
    };
    next();
  } catch (error) {
    next(error);
  }
}
