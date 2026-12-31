import { Schema, defineModel } from "../db/model.js";

// One bid. Guest bidding stays allowed by default: name + contact number
// (contact is stored normalized, admin-only, and never serialized
// publicly; the public bid history shows a masked display name, amount,
// time, and a verified-account flag only). Phase 2 anti-bogus: a signed-in
// bidder's identity comes from the account (userId + verifiedAccount) and
// the contact from the profile when it has a valid mobile number;
// contactSource records whether the number came from the profile or was
// typed in, so admin can weigh guest/unverified bids accordingly.
const bidSchema = new Schema(
  {
    auctionId: { type: String, required: true },
    bidderName: { type: String, required: true, trim: true },
    contact: { type: String, required: true, trim: true },
    messengerName: { type: String, default: "", trim: true },
    userId: { type: String, default: "", trim: true },
    verifiedAccount: { type: Boolean, default: false },
    contactSource: {
      type: String,
      default: "entered",
      enum: ["entered", "account_profile"]
    },
    amount: { type: Number, required: true },
    status: { type: String, default: "valid", enum: ["valid", "voided"] },
    voidReason: { type: String, default: "", trim: true }
  },
  { timestamps: true }
);

export const Bid = defineModel("Bid", bidSchema, { table: "bids" });
