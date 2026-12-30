import { Schema, defineModel, ObjectId } from "../db/model.js";

const reviewSchema = new Schema(
  {
    product: {
      type: ObjectId,
      ref: "Product",
      required: true
    },
    user: {
      type: ObjectId,
      ref: "User"
    },
    guestName: String,
    avatar: String,
    rating: {
      type: Number,
      min: 1,
      max: 5,
      required: true
    },
    comment: {
      type: String,
      required: true
    },
    verifiedPurchase: {
      type: Boolean,
      default: false
    }
  },
  { timestamps: true }
);

export const Review = defineModel("Review", reviewSchema, { table: "reviews" });

