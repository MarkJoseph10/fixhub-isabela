import { Router } from "express";
import { createGuestContactRealtimeTicket, createGuestRealtimeTicket, createRealtimeTicket, openRealtimeStream } from "../controllers/realtimeController.js";
import { protect, protectGuestContact, protectGuestRepair } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const router = Router();
const ticketLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 60,
  message: "Too many realtime connection attempts. Please try again in a few minutes."
});

router.post("/ticket", protect, ticketLimit, createRealtimeTicket);
router.post("/guest-ticket", protectGuestRepair, ticketLimit, createGuestRealtimeTicket);
router.post("/guest-contact-ticket", protectGuestContact, ticketLimit, createGuestContactRealtimeTicket);
// Ticket-authenticated (one-time, 60s). No JWT is accepted in the URL.
router.get("/stream", openRealtimeStream);

export default router;
