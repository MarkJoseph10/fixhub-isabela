import { Schema, defineModel } from "../db/model.js";

// One bid. No account needed: name + contact number (contact is stored
// normalized, admin-only, and never serialized publicly; the public bid
// history shows a masked display name, amount, and time only).
const bidSchema = new Schema(
  {
    auctionId: { type: String, required: true },
    bidderName: { type: String, required: true, trim: true },
    contact: { type: String, required: true, trim: true },
    messengerName: { type: String, default: "", trim: true },
    amount: { type: Number, required: true },
    status: { type: String, default: "valid", enum: ["valid", "voided"] },
    voidReason: { type: String, default: "", trim: true }
  },
  { timestamps: true }
);

export const Bid = defineModel("Bid", bidSchema, { table: "bids" });
