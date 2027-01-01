import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import {
  consumeRealtimeTicket,
  issueRealtimeTicket,
  registerRealtimeClient
} from "../services/realtimeService.js";

// Authenticated with the normal Bearer token. Returns a one-time,
// 60-second ticket for opening the SSE stream without putting the JWT
// in a URL.
export const createRealtimeTicket = asyncHandler(async (req, res) => {
  const { ticket, expiresInSeconds } = issueRealtimeTicket({
    userId: req.user._id,
    role: req.user.role
  });
  res.json({ ticket, expiresInSeconds });
});

export const openRealtimeStream = asyncHandler(async (req, res) => {
  const identity = consumeRealtimeTicket(req.query?.ticket);

  if (!identity) {
    throw new ApiError(401, "Invalid or expired realtime ticket");
  }

  const cleanup = registerRealtimeClient({
    userId: identity.userId,
    role: identity.role,
    res
  });

  req.on("close", cleanup);
  req.on("end", cleanup);
});

// Guest repair realtime: same one-time ticket flow, identity scoped
// to the single repair from the guest session token.
export const createGuestRealtimeTicket = asyncHandler(async (req, res) => {
  const { ticket, expiresInSeconds } = issueRealtimeTicket({
    userId: `guest:${req.guestRepair.repairId}`,
    role: "customer"
  });
  res.json({ ticket, expiresInSeconds });
});

// Guest contact realtime: same one-time ticket flow, identity scoped
// to the single contact conversation from the private access token.
export const createGuestContactRealtimeTicket = asyncHandler(async (req, res) => {
  const { ticket, expiresInSeconds } = issueRealtimeTicket({
    userId: `guest-contact:${req.guestContact.conversationId}`,
    role: "customer"
  });
  res.json({ ticket, expiresInSeconds });
});
