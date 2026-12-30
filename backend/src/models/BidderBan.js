import { Schema, defineModel } from "../db/model.js";

// Banned bidder contact numbers (bogus bids). Checked inside the atomic
// bid transaction; admin-only, never exposed publicly.
const bidderBanSchema = new Schema(
  {
    contact: { type: String, required: true, trim: true },
    bidderName: { type: String, default: "", trim: true },
    reason: { type: String, default: "", trim: true }
  },
  { timestamps: true }
);

export const BidderBan = defineModel("BidderBan", bidderBanSchema, {
  table: "bidder_bans"
});
