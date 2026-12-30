import { Mixed, Schema, defineModel } from "../db/model.js";

// Bidding listing (Dec 30, 2026). Long-term auction: MJ sets startsAt /
// endsAt per listing. reservePrice is admin-only and is stripped from
// every public response (see auctionService.serializeAuctionPublic).
// status is the stored lifecycle (draft/live/cancelled/sold); "ended"
// and "ending soon" are derived from endsAt + server time, never stored,
// so a listing can never be stuck showing Live after its end date.
const auctionSchema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    category: {
      type: String,
      required: true,
      enum: ["phone", "laptop", "computer", "pc_parts", "repaired_unit"]
    },
    brand: { type: String, default: "", trim: true },
    model: { type: String, default: "", trim: true },
    description: { type: String, default: "", trim: true },
    condition: { type: String, default: "", trim: true },
    // Honest disclosure, shown publicly.
    repairedIssue: { type: String, default: "", trim: true },
    repairHistory: { type: String, default: "", trim: true },
    honestDefects: { type: String, default: "", trim: true },
    warrantyNote: { type: String, default: "", trim: true },
    specs: { type: Mixed, default: [] }, // [{ label, value }]
    testResults: { type: Mixed, default: [] }, // [{ label, result }]
    photos: { type: Mixed, default: [] }, // [{ url, alt }] real unit only
    videoUrl: { type: String, default: "", trim: true },
    startingBid: { type: Number, required: true },
    reservePrice: { type: Number, default: null },
    currentBid: { type: Number, default: null },
    bidCount: { type: Number, default: 0 },
    highestBidId: { type: String, default: "" },
    status: {
      type: String,
      default: "draft",
      enum: ["draft", "live", "cancelled", "sold"]
    },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    winnerReplyHours: { type: Number, default: 24 },
    viewCount: { type: Number, default: 0 },
    watchCount: { type: Number, default: 0 },
    soldPrice: { type: Number, default: null },
    soldAt: { type: Date, default: null },
    winnerBidId: { type: String, default: "" },
    relistedFromId: { type: String, default: "" },
    createdBy: { type: String, default: "" }
  },
  { timestamps: true }
);

export const Auction = defineModel("Auction", auctionSchema, { table: "auctions" });
