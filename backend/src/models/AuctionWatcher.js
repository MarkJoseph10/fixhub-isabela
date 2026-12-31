import { Schema, defineModel } from "../db/model.js";

// One real watcher of one bidding listing (Jan 1, 2027 watcher visuals).
// Identity is stored only as a SHA-256 hash (watcherKey): a signed-in
// account id, or a random device token the browser/app keeps on the
// device. The raw device token, watcher name, and contact never exist
// here, and no watcher identity is ever serialized publicly or to
// admin - only the count. userId is kept solely so a signed-in watcher
// can receive outbid / ending-soon / winner notifications.
const auctionWatcherSchema = new Schema(
  {
    auctionId: { type: String, required: true },
    watcherKey: { type: String, required: true, trim: true },
    userId: { type: String, default: "", trim: true },
    endingSoonNotifiedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

export const AuctionWatcher = defineModel("AuctionWatcher", auctionWatcherSchema, {
  table: "auction_watchers"
});
