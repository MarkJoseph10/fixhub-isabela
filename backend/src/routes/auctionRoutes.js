import { Router } from "express";
import {
  auctionAction,
  banBidder,
  createAuction,
  getAdminAuction,
  getPublicAuction,
  listAdminAuctions,
  listBans,
  listPublicAuctions,
  placeBid,
  unbanBidder,
  updateAuction,
  voidBid,
  watchAuction
} from "../controllers/auctionController.js";
import { authorize, protect } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const router = Router();

// Bid attempts are limited per IP + contact number (the limiter keys on
// req.body.contact), so one number cannot flood a listing.
const bidLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 10,
  message: "Too many bid attempts. Please wait a few minutes before bidding again."
});
const watchLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 60,
  message: "Too many watchlist updates. Please try again in a few minutes."
});

// Admin first, so "admin" is never read as an auction id.
const adminOnly = [protect, authorize("admin")];
router.get("/admin", ...adminOnly, listAdminAuctions);
router.post("/admin", ...adminOnly, createAuction);
router.get("/admin/bans", ...adminOnly, listBans);
router.post("/admin/bans", ...adminOnly, banBidder);
router.delete("/admin/bans", ...adminOnly, unbanBidder);
router.get("/admin/:id", ...adminOnly, getAdminAuction);
router.patch("/admin/:id", ...adminOnly, updateAuction);
router.post("/admin/:id/action", ...adminOnly, auctionAction);
router.post("/admin/:id/bids/:bidId/void", ...adminOnly, voidBid);

// Public, no account: browse, view, watch (device-saved), and bid with
// name + contact number only.
router.get("/", listPublicAuctions);
router.get("/:id", getPublicAuction);
router.post("/:id/bids", bidLimit, placeBid);
router.post("/:id/watch", watchLimit, watchAuction);

export default router;
