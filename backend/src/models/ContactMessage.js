import { Schema, defineModel } from "../db/model.js";

const contactMessageSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },
    message: {
      type: String,
      required: true,
      trim: true
    },
    status: {
      type: String,
      enum: ["new", "read", "resolved"],
      default: "new"
    }
  },
  { timestamps: true }
);

export const ContactMessage = defineModel("ContactMessage", contactMessageSchema, { table: "contact_messages" });
