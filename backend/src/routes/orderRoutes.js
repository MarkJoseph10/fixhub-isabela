import { Router } from "express";
import {
  createOrder,
  getAllInstallments,
  getAllOrders,
  getMyInstallments,
  getMyOrders,
  getOrderByReference,
  getOrderById,
  getSellerOrders,
  reviewInstallmentPayment,
  requestRefund,
  submitInstallmentPayment,
  trackOrder,
  uploadPaymentProof,
  updateInstallmentStatus,
  updateRefundStatus,
  updateOrderStatus
} from "../controllers/orderController.js";
import { authorize, protect } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { upload } from "../config/multer.js";

const router = Router();
const orderCreateLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 20,
  message: "Too many orders placed. Please try again in a few minutes."
});
const orderTrackLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 30,
  message: "Too many tracking attempts. Please try again in a few minutes."
});
const paymentProofLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 10,
  message: "Too many payment proof uploads. Please try again in a few minutes."
});

// Order tracking and payment proof require the logged-in owner (or
// admin). Email knowledge alone never grants access.
router.post("/", protect, orderCreateLimit, createOrder);
router.get("/track/:id", protect, orderTrackLimit, trackOrder);
router.post("/:id/payment-proof", protect, paymentProofLimit, upload.single("image"), uploadPaymentProof);
router.post("/:id/installment-payments", protect, paymentProofLimit, upload.single("image"), submitInstallmentPayment);
router.post("/:id/refund-request", protect, paymentProofLimit, upload.single("image"), requestRefund);
router.get("/installments/mine", protect, getMyInstallments);
router.get("/seller/mine", protect, authorize("seller"), getSellerOrders);
router.get("/mine", protect, getMyOrders);
router.get("/installments", protect, authorize("admin"), getAllInstallments);
router.get("/", protect, authorize("admin"), getAllOrders);
router.get("/reference/:reference", protect, getOrderByReference);
router.get("/:id", protect, getOrderById);
router.patch("/:id/installment-payments/:paymentId", protect, authorize("admin"), reviewInstallmentPayment);
router.patch("/:id/installment", protect, authorize("admin"), updateInstallmentStatus);
router.patch("/:id/status", protect, authorize("admin"), updateOrderStatus);
router.patch("/:id/refund", protect, authorize("admin"), updateRefundStatus);

export default router;
