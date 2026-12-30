// Bidding endpoints (Dec 30, 2026). Public: list/detail/bid/watch, no
// account needed. Admin: create/edit/actions/stats/templates behind
// protect + authorize("admin") in auctionRoutes.js.
//
// Atomic bid placement: the auction row is locked with SELECT ... FOR
// UPDATE inside one transaction, the amount is validated against the
// locked current bid (starting minimum PHP 1,000, next bid at least
// +PHP 100), the ban list is checked, then the bid row is inserted and
// the auction totals + anti-snipe extension are written in the same
// transaction. An in-process chain lock also serializes auction
// mutations on this single Render instance (same pattern as
// repairOpsController), so view/watch counters can never overwrite a
// bid that landed at the same moment.
import { Auction } from "../models/Auction.js";
import { Bid } from "../models/Bid.js";
import { BidderBan } from "../models/BidderBan.js";
import { getPool } from "../db/pool.js";
import { newObjectId } from "../db/model.js";
import {
  ANTI_SNIPE_EXTENSION_MS,
  ANTI_SNIPE_WINDOW_MS,
  AUCTION_CATEGORIES,
  buildAuctionTemplates,
  effectiveStatus,
  isBiddable,
  minimumNextBid,
  pesoText,
  serializeAuctionAdmin,
  serializeAuctionPublic,
  serializeBidAdmin,
  serializeBidPublic,
  summarizeAuctions,
  validateAuctionInput,
  validateBidInput
} from "../services/auctionService.js";
import { normalizePhone } from "../services/repairOpsService.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

let auctionChain = Promise.resolve();
function withAuctionLock(handler) {
  return (req, res, next) => {
    const run = () => handler(req, res, next);
    auctionChain = auctionChain.then(run, run);
  };
}

async function loadAuction(id) {
  const auction = id ? await Auction.findById(id) : null;
  if (!auction) throw new ApiError(404, "Bidding listing not found");
  return auction;
}

async function bidsFor(auctionId) {
  const bids = await Bid.find({ auctionId: String(auctionId) });
  return bids
    .map((bid) => bid.toObject())
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function parseRowData(row) {
  return typeof row.data === "string" ? JSON.parse(row.data) : row.data;
}

// --- Public ---------------------------------------------------------------

export const listPublicAuctions = asyncHandler(async (req, res) => {
  const now = new Date();
  const category = String(req.query.category || "").trim();
  const statusFilter = String(req.query.status || "").trim(); // live|ending_soon|sold|ended|all
  const search = String(req.query.search || "").trim().toLowerCase();
  const auctions = await Auction.find({});
  let items = auctions
    .map((auction) => auction.toObject())
    .filter((auction) => auction.status !== "draft" && auction.status !== "cancelled")
    .filter((auction) => !category || auction.category === category)
    .filter(
      (auction) =>
        !search ||
        `${auction.title} ${auction.brand} ${auction.model}`.toLowerCase().includes(search)
    )
    .map((auction) => serializeAuctionPublic(auction, now));
  if (statusFilter && statusFilter !== "all") {
    items = items.filter((item) =>
      statusFilter === "live"
        ? item.status === "live" || item.status === "ending_soon" || item.status === "upcoming"
        : item.status === statusFilter
    );
  }
  const rank = { ending_soon: 0, live: 1, upcoming: 2, ended: 3, sold: 4 };
  items.sort((a, b) => {
    const byRank = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
    if (byRank) return byRank;
    return new Date(a.endsAt) - new Date(b.endsAt);
  });
  res.json({ auctions: items, categories: AUCTION_CATEGORIES, serverNow: now.toISOString() });
});

export const getPublicAuction = withAuctionLock(
  asyncHandler(async (req, res) => {
    const auction = await loadAuction(req.params.id);
    if (auction.status === "draft" || auction.status === "cancelled") {
      throw new ApiError(404, "Bidding listing not found");
    }
    auction.viewCount = Number(auction.viewCount || 0) + 1;
    await auction.save();
    const now = new Date();
    const bids = await bidsFor(auction._id);
    res.json({
      auction: serializeAuctionPublic(auction.toObject(), now),
      bids: bids.filter((bid) => bid.status === "valid").map(serializeBidPublic),
      serverNow: now.toISOString()
    });
  })
);

// Device-saved watchlist: the browser keeps the list, this only keeps
// the watcher count honest for the admin dashboard.
export const watchAuction = withAuctionLock(
  asyncHandler(async (req, res) => {
    const auction = await loadAuction(req.params.id);
    if (auction.status === "draft" || auction.status === "cancelled") {
      throw new ApiError(404, "Bidding listing not found");
    }
    const watching = req.body?.watching !== false;
    auction.watchCount = Math.max(0, Number(auction.watchCount || 0) + (watching ? 1 : -1));
    await auction.save();
    res.json({ watchCount: auction.watchCount, serverNow: new Date().toISOString() });
  })
);

export const placeBid = withAuctionLock(
  asyncHandler(async (req, res) => {
    const input = validateBidInput(req.body || {});
    const auctionId = String(req.params.id || "");
    const client = await getPool().connect();
    try {
      await client.query("begin");
      const locked = await client.query(
        `select id, data from ${Auction.qualifiedTable} where id = $1 for update`,
        [auctionId]
      );
      if (!locked.rows.length) throw new ApiError(404, "Bidding listing not found");
      const data = parseRowData(locked.rows[0]);
      const now = new Date();

      if (!isBiddable(data, now)) {
        const status = effectiveStatus(data, now);
        throw new ApiError(
          409,
          status === "upcoming"
            ? "Bidding has not started yet for this listing"
            : "Bidding is already closed for this listing"
        );
      }

      const ban = await client.query(
        `select id from ${BidderBan.qualifiedTable} where data->>'contact' = $1 limit 1`,
        [input.contact]
      );
      if (ban.rows.length) {
        throw new ApiError(403, "This contact number is not allowed to bid. Please contact FixHub Isabela.");
      }

      const minimum = minimumNextBid(data);
      if (input.amount < minimum) {
        throw new ApiError(
          409,
          data.currentBid
            ? `Your bid must be at least ${pesoText(minimum)} (current bid ${pesoText(data.currentBid)} + ${pesoText(100)})`
            : `Your bid must be at least ${pesoText(minimum)}`
        );
      }

      const bidId = newObjectId();
      const bidData = {
        _id: bidId,
        auctionId,
        bidderName: input.bidderName,
        contact: input.contact,
        messengerName: input.messengerName,
        amount: input.amount,
        status: "valid",
        voidReason: "",
        createdAt: now.toISOString(),
        updatedAt: now.toISOString()
      };
      await client.query(
        `insert into ${Bid.qualifiedTable} (id, data, created_at, updated_at) values ($1, $2::jsonb, $3, $4)`,
        [bidId, JSON.stringify(bidData), now.toISOString(), now.toISOString()]
      );

      // Anti-snipe: bid in the last 2 minutes extends the end by 2 minutes.
      let endsAt = new Date(data.endsAt);
      let extended = false;
      if (endsAt.getTime() - now.getTime() <= ANTI_SNIPE_WINDOW_MS) {
        endsAt = new Date(endsAt.getTime() + ANTI_SNIPE_EXTENSION_MS);
        extended = true;
      }

      const updated = {
        ...data,
        currentBid: input.amount,
        bidCount: Number(data.bidCount || 0) + 1,
        highestBidId: bidId,
        endsAt: endsAt.toISOString(),
        updatedAt: now.toISOString()
      };
      await client.query(
        `update ${Auction.qualifiedTable} set data = $2::jsonb, updated_at = $3 where id = $1`,
        [auctionId, JSON.stringify(updated), now.toISOString()]
      );
      await client.query("commit");

      res.status(201).json({
        message: extended
          ? "Bid placed. Bidding was extended by 2 minutes because the bid came in near the end."
          : "Bid placed. You are the highest bidder for now.",
        auction: serializeAuctionPublic(updated, now),
        bid: serializeBidPublic(bidData),
        extended,
        serverNow: now.toISOString()
      });
    } catch (error) {
      await client.query("rollback").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  })
);

// --- Admin ----------------------------------------------------------------

export const listAdminAuctions = asyncHandler(async (_req, res) => {
  const now = new Date();
  const [auctions, bids] = await Promise.all([Auction.find({}), Bid.find({})]);
  const bidsByAuction = new Map();
  for (const bid of bids) {
    const plain = bid.toObject();
    const list = bidsByAuction.get(plain.auctionId) || [];
    list.push(plain);
    bidsByAuction.set(plain.auctionId, list);
  }
  const items = auctions
    .map((auction) => auction.toObject())
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map((auction) => serializeAuctionAdmin(auction, bidsByAuction.get(String(auction._id)) || [], now));
  res.json({
    auctions: items,
    stats: summarizeAuctions(
      auctions.map((a) => a.toObject()),
      bids.map((b) => b.toObject()),
      now
    ),
    categories: AUCTION_CATEGORIES,
    serverNow: now.toISOString()
  });
});

export const getAdminAuction = asyncHandler(async (req, res) => {
  const auction = await loadAuction(req.params.id);
  const bids = await bidsFor(auction._id);
  res.json({
    auction: serializeAuctionAdmin(auction.toObject(), bids),
    bids: bids.map(serializeBidAdmin),
    templates: buildAuctionTemplates(auction.toObject(), bids),
    autoSend: false,
    serverNow: new Date().toISOString()
  });
});

export const createAuction = withAuctionLock(
  asyncHandler(async (req, res) => {
    const input = validateAuctionInput(req.body || {});
    const auction = await Auction.create({ ...input, createdBy: String(req.user?._id || "") });
    res.status(201).json({
      message: "Bidding listing created.",
      auction: serializeAuctionAdmin(auction.toObject(), [])
    });
  })
);

export const updateAuction = withAuctionLock(
  asyncHandler(async (req, res) => {
    const auction = await loadAuction(req.params.id);
    if (auction.status === "sold" || auction.status === "cancelled") {
      throw new ApiError(409, "Sold or cancelled listings cannot be edited. Relist instead.");
    }
    const bids = await bidsFor(auction._id);
    const input = validateAuctionInput(req.body || {}, {
      existing: auction.toObject(),
      hasBids: bids.some((bid) => bid.status === "valid")
    });
    Object.assign(auction, input);
    await auction.save();
    res.json({
      message: "Bidding listing updated.",
      auction: serializeAuctionAdmin(auction.toObject(), bids)
    });
  })
);

// action: end_early | cancel | mark_sold | relist
export const auctionAction = withAuctionLock(
  asyncHandler(async (req, res) => {
    const auction = await loadAuction(req.params.id);
    const action = String(req.body?.action || "").trim();
    const now = new Date();
    const bids = await bidsFor(auction._id);
    const valid = bids
      .filter((bid) => bid.status === "valid")
      .sort((a, b) => Number(b.amount) - Number(a.amount));
    const winner = valid[0] || null;

    if (action === "end_early") {
      if (auction.status !== "live") throw new ApiError(409, "Only a live listing can end early");
      auction.endsAt = now;
      await auction.save();
      return res.json({ message: "Bidding ended early.", auction: serializeAuctionAdmin(auction.toObject(), bids, now) });
    }

    if (action === "cancel") {
      if (auction.status === "sold") throw new ApiError(409, "A sold listing cannot be cancelled");
      auction.status = "cancelled";
      await auction.save();
      return res.json({ message: "Listing cancelled. It is hidden from the public bidding page.", auction: serializeAuctionAdmin(auction.toObject(), bids, now) });
    }

    if (action === "mark_sold") {
      if (auction.status === "sold") throw new ApiError(409, "This listing is already marked sold");
      if (auction.status === "cancelled") throw new ApiError(409, "A cancelled listing cannot be marked sold");
      const soldPrice = req.body?.soldPrice
        ? Math.floor(Number(req.body.soldPrice))
        : winner
          ? Number(winner.amount)
          : null;
      if (!soldPrice || soldPrice <= 0) {
        throw new ApiError(400, "No winning bid yet. Enter the sold price, or wait for a bid.");
      }
      auction.status = "sold";
      auction.soldPrice = soldPrice;
      auction.soldAt = now;
      auction.winnerBidId = winner ? String(winner._id) : "";
      if (new Date(auction.endsAt) > now) auction.endsAt = now;
      await auction.save();
      return res.json({ message: "Marked as sold. It now appears in the sold archive.", auction: serializeAuctionAdmin(auction.toObject(), bids, now) });
    }

    if (action === "relist") {
      const endsAt = req.body?.endsAt ? new Date(req.body.endsAt) : null;
      if (!endsAt || Number.isNaN(endsAt.getTime()) || endsAt <= now) {
        throw new ApiError(400, "Relist needs a new end date in the future");
      }
      const source = auction.toObject();
      const relisted = await Auction.create({
        title: source.title,
        category: source.category,
        brand: source.brand,
        model: source.model,
        description: source.description,
        condition: source.condition,
        repairedIssue: source.repairedIssue,
        repairHistory: source.repairHistory,
        honestDefects: source.honestDefects,
        warrantyNote: source.warrantyNote,
        specs: source.specs || [],
        testResults: source.testResults || [],
        photos: source.photos || [],
        videoUrl: source.videoUrl || "",
        startingBid: source.startingBid,
        reservePrice: source.reservePrice,
        status: "live",
        startsAt: now,
        endsAt,
        winnerReplyHours: source.winnerReplyHours,
        relistedFromId: String(source._id),
        createdBy: String(req.user?._id || "")
      });
      return res.status(201).json({
        message: "Relisted as a new bidding listing with a fresh end date.",
        auction: serializeAuctionAdmin(relisted.toObject(), [], now)
      });
    }

    throw new ApiError(400, "Unknown action. Use end_early, cancel, mark_sold, or relist.");
  })
);

export const voidBid = withAuctionLock(
  asyncHandler(async (req, res) => {
    const auction = await loadAuction(req.params.id);
    const bid = await Bid.findById(req.params.bidId);
    if (!bid || String(bid.auctionId) !== String(auction._id)) {
      throw new ApiError(404, "Bid not found on this listing");
    }
    if (bid.status === "voided") throw new ApiError(409, "This bid is already voided");
    bid.status = "voided";
    bid.voidReason = String(req.body?.reason || "Voided by admin").slice(0, 200);
    await bid.save();

    // Recompute the current bid from the remaining valid bids.
    const bids = await bidsFor(auction._id);
    const valid = bids
      .filter((entry) => entry.status === "valid")
      .sort((a, b) => Number(b.amount) - Number(a.amount));
    auction.currentBid = valid.length ? Number(valid[0].amount) : null;
    auction.bidCount = valid.length;
    auction.highestBidId = valid.length ? String(valid[0]._id) : "";
    await auction.save();
    res.json({
      message: "Bid voided. Current bid recomputed from the remaining valid bids.",
      auction: serializeAuctionAdmin(auction.toObject(), bids),
      bids: bids.map(serializeBidAdmin)
    });
  })
);

export const banBidder = withAuctionLock(
  asyncHandler(async (req, res) => {
    let contact = normalizePhone(req.body?.contact || "");
    let bidderName = String(req.body?.name || "").trim();
    if (req.body?.bidId) {
      const bid = await Bid.findById(req.body.bidId);
      if (!bid) throw new ApiError(404, "Bid not found");
      contact = bid.contact;
      bidderName = bidderName || bid.bidderName;
    }
    if (!/^09\d{9}$/.test(contact)) {
      throw new ApiError(400, "A valid contact number (or a bid) is required to ban");
    }
    const existing = await BidderBan.findOne({ contact });
    if (existing) {
      return res.json({ message: "This contact number is already banned.", banned: true, contact });
    }
    await BidderBan.create({
      contact,
      bidderName,
      reason: String(req.body?.reason || "Bogus bidding").slice(0, 200)
    });
    res.status(201).json({ message: "Bidder banned. This number can no longer place bids.", banned: true, contact });
  })
);

export const unbanBidder = withAuctionLock(
  asyncHandler(async (req, res) => {
    const contact = normalizePhone(req.body?.contact || "");
    const existing = contact ? await BidderBan.findOne({ contact }) : null;
    if (!existing) throw new ApiError(404, "This contact number is not banned");
    await existing.deleteOne();
    res.json({ message: "Ban removed. This number can bid again.", banned: false, contact });
  })
);

export const listBans = asyncHandler(async (_req, res) => {
  const bans = await BidderBan.find({});
  res.json({
    bans: bans.map((ban) => {
      const plain = ban.toObject();
      return {
        _id: String(plain._id),
        contact: plain.contact,
        bidderName: plain.bidderName || "",
        reason: plain.reason || "",
        createdAt: plain.createdAt
      };
    })
  });
});
