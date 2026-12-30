import { Router } from "express";
import { upload, uploadVideo } from "../config/multer.js";
import { uploadImage, uploadVideoFile } from "../controllers/uploadController.js";
import { authorize, protect } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const router = Router();
const uploadLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 60,
  message: "Too many uploads. Please try again in a few minutes."
});

router.post("/", protect, authorize("admin"), uploadLimit, upload.single("image"), uploadImage);
router.post("/video", protect, authorize("admin"), uploadLimit, uploadVideo.single("video"), uploadVideoFile);

export default router;
