import { Schema, defineModel } from "../db/model.js";

const newsletterSubscriberSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    }
  },
  { timestamps: true }
);

export const NewsletterSubscriber = defineModel("NewsletterSubscriber", newsletterSubscriberSchema, { table: "newsletter_subscribers" });
