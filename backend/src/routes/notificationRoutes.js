import { Router } from "express";
import {
  getGuestNotifications,
  getMyNotifications,
  markAllGuestNotificationsRead,
  markGuestNotificationRead,
  registerDeviceToken,
  markAllNotificationsRead,
  markNotificationRead,
  unregisterDeviceToken
} from "../controllers/notificationController.js";
import { protect, protectGuestRepair } from "../middleware/auth.js";

const router = Router();

router.get("/", protect, getMyNotifications);
router.get("/guest", protectGuestRepair, getGuestNotifications);
router.patch("/guest/read-all", protectGuestRepair, markAllGuestNotificationsRead);
router.patch("/guest/:id/read", protectGuestRepair, markGuestNotificationRead);
router.post("/device", protect, registerDeviceToken);
router.delete("/device", protect, unregisterDeviceToken);
router.patch("/read-all", protect, markAllNotificationsRead);
router.patch("/:id/read", protect, markNotificationRead);

export default router;
