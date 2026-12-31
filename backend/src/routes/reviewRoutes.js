import { Router } from "express";
import { addReview, getRepairTestimonials, getReviewsForProduct } from "../controllers/reviewController.js";
import { protect } from "../middleware/auth.js";

const router = Router();

// Public testimonials: completed, customer-rated repairs only.
// Declared before "/:productId" so it is never read as a product id.
router.get("/repair-testimonials", getRepairTestimonials);
router.get("/:productId", getReviewsForProduct);
router.post("/:productId", protect, addReview);

export default router;
