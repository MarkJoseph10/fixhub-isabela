import { Router } from "express";
import { uploadChatMedia } from "../config/multer.js";
import {
  getContactMessages,
  recoverGuestContactThread,
  submitContactMessage
} from "../controllers/contactController.js";
import {
  getGuestContactConversation,
  getGuestContactUnreadCount,
  markGuestContactConversationRead,
  revokeGuestContactAccess,
  sendGuestContactMessage
} from "../controllers/conversationController.js";
import { authorize, optionalAuth, protect, protectGuestContact } from "../middleware/auth.js";
import { createMultiRateLimiter, createRateLimiter } from "../middleware/rateLimit.js";

const router = Router();
const contactRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  maxAttempts: 3,
  message: "Too many contact form submissions. Please try again later."
});

// Recovery guessing guard: per IP, per reference, and per proof value,
// so rotating one dimension does not dodge the others.
const recoveryRateLimit = createMultiRateLimiter({
  windowMs: 15 * 60 * 1000,
  message: "Too many recovery attempts. Please wait a few minutes and try again.",
  rules: [
    {
      name: "ip",
      max: 20,
      key: (req) => `contact-recover:ip:${req.ip || req.socket?.remoteAddress || "unknown"}`
    },
    {
      name: "reference",
      max: 8,
      key: (req) => {
        const reference = String(req.body?.reference || "").trim().toUpperCase();
        return reference ? `contact-recover:ref:${reference}` : null;
      }
    },
    {
      name: "proof",
      max: 8,
      key: (req) => {
        const proof = String(
          req.body?.proof || req.body?.email || req.body?.contact || req.body?.contactNumber || ""
        )
          .trim()
          .toLowerCase();
        return proof ? `contact-recover:proof:${proof}` : null;
      }
    }
  ]
});

const guestMessageLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 60,
  message: "Too many messages. Please slow down and try again in a few minutes."
});

router.post("/", contactRateLimit, optionalAuth, submitContactMessage);
router.post("/recover", recoveryRateLimit, recoverGuestContactThread);
// Private guest thread: token opens exactly one conversation.
router.get("/thread", protectGuestContact, getGuestContactConversation);
router.get("/thread/unread-count", protectGuestContact, getGuestContactUnreadCount);
router.post(
  "/thread/messages",
  protectGuestContact,
  guestMessageLimit,
  uploadChatMedia.array("attachments", 4),
  sendGuestContactMessage
);
router.patch("/thread/read", protectGuestContact, markGuestContactConversationRead);
router.post("/thread/revoke", protectGuestContact, revokeGuestContactAccess);
router.get("/", protect, authorize("admin"), getContactMessages);

export default router;
