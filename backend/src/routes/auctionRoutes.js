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
import { authorize, optionalAuth, protect } from "../middleware/auth.js";
import { createBidRateLimiter, createRateLimiter } from "../middleware/rateLimit.js";

const router = Router();

// Phase 2 anti-bogus: bid attempts are limited per IP, per contact, per
// IP+listing, per contact+listing, and per account (see rateLimit.js), so
// rotating numbers from one IP no longer dodges the quota.
const bidLimit = createBidRateLimiter();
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

// Public: browse, view, watch (real hashed watcher rows, count only), and bid. Guest bidding
// (name + contact) is the default; optionalAuth only flags signed-in
// bidders as verified and enforces listings admin marked requireAccount.
router.get("/", optionalAuth, listPublicAuctions);
router.get("/:id", optionalAuth, getPublicAuction);
router.post("/:id/bids", optionalAuth, bidLimit, placeBid);
router.post("/:id/watch", optionalAuth, watchLimit, watchAuction);

export default router;
