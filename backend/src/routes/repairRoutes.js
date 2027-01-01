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
  bookRepairSlot,
  bookGuestRepairSlot,
  claimGuestRepairRequest,
  respondGuestRepairQuote
} from "../controllers/repairController.js";
import {
  addRepairPhotoLink,
  bulkCreateEstimateRates,
  createEstimateRate,
  createInventoryPart,
  createQueueEntry,
  dryRunBackupImport,
  importBackupCreateMissing,
  deleteEstimateRate,
  deleteInventoryPart,
  exportCsv,
  getCostingSummary,
  getPublicEstimate,
  getPublicQueue,
  getRepairMessageTemplates,
  linkInventoryPartToRepair,
  removeRepairPhoto,
  listAdminQueue,
  listEstimateRates,
  listInventory,
  searchCustomerByPhone,
  unlinkRepairPart,
  updateEstimateRate,
  updateInventoryPart,
  updateQueueEntry,
  updateRepairBookingConfirmation,
  updateRepairCosting,
  updateRepairPhotoConsent,
  updateRepairPublicInfo,
  updateRepairWarranty
} from "../controllers/repairOpsController.js";
import { getRepairTestimonials } from "../controllers/reviewController.js";
import { authorize, protect, protectGuestRepair } from "../middleware/auth.js";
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
const estimateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 40,
  message: "Too many estimate requests. Please try again in a few minutes."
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
// Phase 3 public: estimate calculator and walk-in queue display
// (queue shows numbers/status only, never personal data).
router.post("/estimate", estimateLimit, getPublicEstimate);
router.get("/queue/public", getPublicQueue);
// Real testimonials only: completed + customer-rated repairs.
router.get("/testimonials", getRepairTestimonials);

// Phase 3 admin-only operations. Declared before "/:id" so "admin" is
// never read as a repair id.
const adminOnly = [protect, authorize("admin")];
router.get("/admin/estimate-rates", ...adminOnly, listEstimateRates);
router.post("/admin/estimate-rates", ...adminOnly, createEstimateRate);
router.post("/admin/estimate-rates/bulk", ...adminOnly, bulkCreateEstimateRates);
router.patch("/admin/estimate-rates/:rateId", ...adminOnly, updateEstimateRate);
router.delete("/admin/estimate-rates/:rateId", ...adminOnly, deleteEstimateRate);
router.get("/admin/inventory", ...adminOnly, listInventory);
router.post("/admin/inventory", ...adminOnly, createInventoryPart);
router.patch("/admin/inventory/:partId", ...adminOnly, updateInventoryPart);
router.delete("/admin/inventory/:partId", ...adminOnly, deleteInventoryPart);
router.get("/admin/queue", ...adminOnly, listAdminQueue);
router.post("/admin/queue", ...adminOnly, createQueueEntry);
router.patch("/admin/queue/:entryId", ...adminOnly, updateQueueEntry);
router.get("/admin/costing-summary", ...adminOnly, getCostingSummary);
router.get("/admin/customers/search", ...adminOnly, searchCustomerByPhone);
router.get("/admin/export/:kind", ...adminOnly, exportCsv);
router.post("/admin/backup/dry-run", ...adminOnly, dryRunBackupImport);
router.post("/admin/backup/import", ...adminOnly, importBackupCreateMissing);

// Guest-token actions (booking audit gap 1): Bearer guest token scoped
// to one guest booking. Declared before "/:id" so "guest" is never
// read as a repair id; any id in the body is ignored.
router.patch("/guest/quote/respond", protectGuestRepair, respondGuestRepairQuote);
router.patch("/guest/slots/:slotId/book", protectGuestRepair, bookGuestRepairSlot);
router.patch("/guest/claim", protectGuestRepair, claimLimit, claimGuestRepairRequest);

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
// Phase 3 per-repair admin tools.
router.patch("/:id/public-info", ...adminOnly, updateRepairPublicInfo);
// Phase 2 booking confirmation / no-show / deposit state (admin-only).
router.patch("/:id/booking-confirmation", ...adminOnly, updateRepairBookingConfirmation);
router.get("/:id/message-templates", ...adminOnly, getRepairMessageTemplates);
router.post("/:id/parts/link", ...adminOnly, linkInventoryPartToRepair);
router.delete("/:id/parts/:partEntryId", ...adminOnly, unlinkRepairPart);
router.patch("/:id/costing", ...adminOnly, updateRepairCosting);
router.patch("/:id/warranty", ...adminOnly, updateRepairWarranty);
router.post("/:id/photos/link", ...adminOnly, addRepairPhotoLink);
router.post("/:id/photos/remove", ...adminOnly, removeRepairPhoto);
router.patch("/:id/photo-consent", ...adminOnly, updateRepairPhotoConsent);

export default router;
