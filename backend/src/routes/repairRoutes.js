import { Router } from "express";
import { uploadChatMedia } from "../config/multer.js";
import {
  addRepairAvailableSlot,
  assignRepairRequest,
  claimRepairRequest,
  createRepairRequest,
  finalizeRepairRequest,
  getAllRepairRequests,
  getMyRepairRequests,
  getRepairBookingOptions,
  getRepairRequestById,
  getSellerRepairRequests,
  respondRepairQuote,
  submitRepairQuote,
  submitRepairRating,
  updateRepairDispute,
  updateRepairSchedule,
  updateRepairServicePoints,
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

router.get("/options", protect, getRepairBookingOptions);
router.get("/mine", protect, getMyRepairRequests);
router.get("/seller/mine", protect, getSellerRepairRequests);
router.get("/", protect, getAllRepairRequests);
router.patch("/service-points/:sellerId?", protect, updateRepairServicePoints);
router.post("/", protect, repairCreateLimit, uploadChatMedia.array("attachments", 4), createRepairRequest);
router.get("/:id", protect, getRepairRequestById);
router.patch("/:id/assign", protect, assignRepairRequest);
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
