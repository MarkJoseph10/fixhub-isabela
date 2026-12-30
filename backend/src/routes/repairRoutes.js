import { Router } from "express";
import { uploadChatMedia } from "../config/multer.js";
import {
  addRepairAvailableSlot,
  claimRepairRequest,
  createPublicRepairRequest,
  createRepairRequest,
  finalizeRepairRequest,
  getAllRepairRequests,
  getMyRepairRequests,
  getRepairBookingOptions,
  getRepairRequestById,
  respondRepairQuote,
  submitRepairQuote,
  submitRepairRating,
  trackPublicRepairRequest,
  updateRepairDispute,
  updateRepairSchedule,
  updateRepairSlot,
  updateRepairStatus,
  uploadRepairAttachments,
  bookRepairSlot
} from "../controllers/repairController.js";
import { protect } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const router = Router();
const repairCreateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 10,
  message: "Too many repair bookings. Please try again in a few minutes."
});
const repairUploadLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 30,
  message: "Too many repair attachment uploads. Please try again in a few minutes."
});
const claimLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 10,
  message: "Too many claim code attempts. Please try again in a few minutes."
});
const trackLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 20,
  message: "Too many tracking attempts. Please try again in a few minutes."
});

// Phase 2 solo repair shop: seller queue, seller assignment, and service
// points are disabled. Controllers stay on disk; these routes answer 410.
const sellerDisabled = (_req, res) => {
  res.status(410).json({
    message: "FixHub Isabela is a solo repair shop. Seller and technician accounts are no longer available."
  });
};
router.all("/seller/mine", sellerDisabled);
router.all("/service-points/:sellerId?", sellerDisabled);
router.all("/:id/assign", sellerDisabled);

// Public, no account: shop/services info, booking request, status tracking.
router.get("/options", getRepairBookingOptions);
router.post("/public", repairCreateLimit, uploadChatMedia.array("attachments", 4), createPublicRepairRequest);
router.post("/track", trackLimit, trackPublicRepairRequest);

router.get("/mine", protect, getMyRepairRequests);
router.get("/", protect, getAllRepairRequests);
router.post("/", protect, repairCreateLimit, uploadChatMedia.array("attachments", 4), createRepairRequest);
router.get("/:id", protect, getRepairRequestById);
router.patch("/:id/status", protect, updateRepairStatus);
router.patch("/:id/quote", protect, submitRepairQuote);
router.patch("/:id/quote/respond", protect, respondRepairQuote);
router.post("/:id/slots", protect, addRepairAvailableSlot);
router.patch("/:id/slots/:slotId", protect, updateRepairSlot);
router.patch("/:id/slots/:slotId/book", protect, bookRepairSlot);
router.patch("/:id/schedule", protect, updateRepairSchedule);
router.post("/:id/attachments/:category", protect, repairUploadLimit, uploadChatMedia.array("attachments", 4), uploadRepairAttachments);
router.patch("/:id/finalize", protect, finalizeRepairRequest);
router.patch("/:id/rating", protect, submitRepairRating);
router.patch("/:id/dispute", protect, updateRepairDispute);
router.patch("/:id/claim", protect, claimLimit, claimRepairRequest);

export default router;
