import { Schema, defineModel, ObjectId, Mixed } from "../db/model.js";

const notificationSchema = new Schema(
  {
    recipientUser: {
      type: ObjectId,
      ref: "User",
      default: null,
      index: true
    },
    // Guest customer notifications: addressed to one repair request,
    // read with the guest session token for that repair only.
    recipientRepair: {
      type: ObjectId,
      ref: "RepairRequest",
      default: null,
      index: true
    },
    // Guest contact-thread notifications: addressed to one contact
    // conversation, read with that thread's private access token.
    recipientConversation: {
      type: ObjectId,
      ref: "Conversation",
      default: null,
      index: true
    },
    recipientRole: {
      type: String,
      enum: ["admin", "customer", "seller"],
      default: null,
      index: true
    },
    type: {
      type: String,
      required: true,
      trim: true,
      index: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    message: {
      type: String,
      required: true,
      trim: true
    },
    link: {
      type: String,
      default: "",
      trim: true
    },
    data: {
      type: Mixed,
      default: {}
    },
    createdBy: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    readAt: {
      type: Date,
      default: null,
      index: true
    }
  },
  { timestamps: true }
);

notificationSchema.index({ recipientUser: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ recipientRole: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ recipientRepair: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ recipientConversation: 1, readAt: 1, createdAt: -1 });

export const Notification = defineModel("Notification", notificationSchema, { table: "notifications" });
