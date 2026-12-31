import { Order } from "../models/Order.js";
import { RepairRequest } from "../models/RepairRequest.js";
import { repairTestimonials } from "../services/repairOpsService.js";
import { Product } from "../models/Product.js";
import { Review } from "../models/Review.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

async function recalculateProductRating(productId) {
  const reviewStats = await Review.aggregate([
    { $match: { product: productId } },
    {
      $group: {
        _id: "$product",
        averageRating: { $avg: "$rating" },
        reviewCount: { $sum: 1 }
      }
    }
  ]);

  const summary = reviewStats[0] || { averageRating: 0, reviewCount: 0 };

  await Product.findByIdAndUpdate(productId, {
    rating: Number(summary.averageRating || 0).toFixed ? Number(Number(summary.averageRating || 0).toFixed(1)) : 0,
    reviewCount: summary.reviewCount
  });
}

// FixHub is a solo repair shop: product reviews are gated to verified
// purchases only (no fake/unverified reviews). Repair customers rate
// their completed repair via PATCH /repairs/:id/rating, and public
// testimonials come only from those completed, rated repairs.
export const getRepairTestimonials = asyncHandler(async (req, res) => {
  const repairs = await RepairRequest.find({ status: "completed" }).sort({ completedAt: -1 });
  const testimonials = repairTestimonials(repairs, req.query.limit);
  const averageRating = testimonials.length
    ? Math.round((testimonials.reduce((sum, item) => sum + item.rating, 0) / testimonials.length) * 10) / 10
    : null;
  res.json({ testimonials, count: testimonials.length, averageRating });
});

export const addReview = asyncHandler(async (req, res) => {
  const rating = Number(req.body?.rating);
  const comment = String(req.body?.comment || "").trim();
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new ApiError(400, "Rating must be a whole number between 1 and 5");
  }
  if (!comment || comment.length > 1000) {
    throw new ApiError(400, "Comment is required (maximum 1000 characters)");
  }
  const product = await Product.findById(req.params.productId);

  if (!product) {
    throw new ApiError(404, "Product not found");
  }

  const alreadyReviewed = await Review.findOne({
    product: product._id,
    user: req.user._id
  });

  if (alreadyReviewed) {
    throw new ApiError(400, "You already reviewed this product");
  }

  const verifiedPurchase = Boolean(
    await Order.findOne({
      user: req.user._id,
      "items.product": product._id
    })
  );
  if (!verifiedPurchase) {
    throw new ApiError(403, "Only verified buyers can review a product. Repair customers can rate a completed repair from their repair record.");
  }

  const review = await Review.create({
    product: product._id,
    user: req.user._id,
    guestName: req.user.name,
    avatar: req.user.avatar || "",
    rating,
    comment,
    verifiedPurchase
  });

  await recalculateProductRating(product._id);

  res.status(201).json(review);
});

export const getReviewsForProduct = asyncHandler(async (req, res) => {
  // Public list shows verified-purchase reviews only.
  const reviews = await Review.find({ product: req.params.productId, verifiedPurchase: true })
    .sort({ createdAt: -1 })
    .populate("user", "name avatar");

  res.json(reviews);
});

