import { Schema, defineModel } from "../db/model.js";

// Banned bidders (bogus bids): contact number, plus the account id when
// the banned bid came from a signed-in account, so changing the typed
// number does not dodge the ban. Checked inside the atomic bid
// transaction; admin-only, never exposed publicly.
const bidderBanSchema = new Schema(
  {
    contact: { type: String, required: true, trim: true },
    userId: { type: String, default: "", trim: true },
    verifiedAccount: { type: Boolean, default: false },
    bidderName: { type: String, default: "", trim: true },
    reason: { type: String, default: "", trim: true }
  },
  { timestamps: true }
);

export const BidderBan = defineModel("BidderBan", bidderBanSchema, {
  table: "bidder_bans"
});
