// Bidding endpoints (Dec 30, 2026). Public: list/detail/bid/watch; guest
// bidding by default, signed-in bidders flagged verified, admin may
// require an account per listing (Phase 2 anti-bogus, no paid SMS/OTP).
// Admin: create/edit/actions (incl. winner contact flow)/stats/templates
// behind protect + authorize("admin") in auctionRoutes.js.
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
import { AuctionWatcher } from "../models/AuctionWatcher.js";
import { Bid } from "../models/Bid.js";
import { BidderBan } from "../models/BidderBan.js";
import { getPool } from "../db/pool.js";
import { newObjectId } from "../db/model.js";
import {
  AUCTION_CATEGORIES,
  MIN_AUCTION_DURATION_MS,
  antiSnipeEndsAt,
  assertBidderAllowed,
  buildAuctionTemplates,
  effectiveStatus,
  isBiddable,
  minimumNextBid,
  pesoText,
  planWinnerTransition,
  resolveBidderIdentity,
  serializeAuctionAdmin,
  serializeAuctionPublic,
  serializeBidAdmin,
  serializeBidPublic,
  summarizeAuctions,
  validateAuctionInput,
  validateBidInput,
  watcherIdentity
} from "../services/auctionService.js";
import { createNotifications } from "../services/notificationService.js";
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

// Real watcher counts (Jan 1, 2027): one AuctionWatcher row per watcher
// per listing, identity hashed. Counts are always read from those rows,
// never from the old blind +/- counter, and identities never leave the
// server - public and admin responses carry the count only.
async function watcherCountsMap() {
  const rows = await AuctionWatcher.find({});
  const counts = new Map();
  for (const row of rows) {
    const id = String(row.auctionId);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

async function watchCountFor(auctionId) {
  const rows = await AuctionWatcher.find({ auctionId: String(auctionId) });
  return rows.length;
}

// Bidding alerts for signed-in users only (guests get in-app alerts on
// their device watchlist). A notification failure must never fail a bid.
async function notifyBidding({ userIds = [], type, title, message, auctionId }) {
  const recipients = [...new Set(userIds.map(String).filter(Boolean))].map((userId) => ({ userId }));
  if (!recipients.length) return;
  try {
    await createNotifications({
      recipients,
      type,
      title,
      message,
      link: `/bidding/${auctionId}`,
      data: { auctionId: String(auctionId) }
    });
  } catch {
    // Alert delivery is best-effort; the bid/watch itself already saved.
  }
}

// Ending-soon alert, once per signed-in watcher. Checked lazily when a
// signed-in watcher loads the list/detail or starts watching, so no
// scheduler is needed on the free tier.
async function maybeNotifyEndingSoon(auction, user, now = new Date()) {
  if (!user?._id) return;
  if (effectiveStatus(auction, now) !== "ending_soon") return;
  const rows = await AuctionWatcher.find({ auctionId: String(auction._id), userId: String(user._id) });
  const row = rows[0];
  if (!row || row.endingSoonNotifiedAt) return;
  row.endingSoonNotifiedAt = now;
  await row.save();
  await notifyBidding({
    userIds: [String(user._id)],
    type: "bidding_ending_soon",
    title: "Bidding ending soon",
    message: `${auction.title} ends within 24 hours. Current bid ${auction.currentBid ? pesoText(auction.currentBid) : "none yet"}.`,
    auctionId: auction._id
  });
}

// --- Public ---------------------------------------------------------------

export const listPublicAuctions = asyncHandler(async (req, res) => {
  const now = new Date();
  const category = String(req.query.category || "").trim();
  const statusFilter = String(req.query.status || "").trim(); // live|ending_soon|sold|ended|all
  const search = String(req.query.search || "").trim().toLowerCase();
  const [auctions, watcherCounts] = await Promise.all([Auction.find({}), watcherCountsMap()]);
  if (req.user) {
    for (const auction of auctions) {
      await maybeNotifyEndingSoon(auction.toObject(), req.user, now);
    }
  }
  let items = auctions
    .map((auction) => auction.toObject())
    .filter((auction) => auction.status !== "draft" && auction.status !== "cancelled")
    .filter((auction) => !category || auction.category === category)
    .filter(
      (auction) =>
        !search ||
        `${auction.title} ${auction.brand} ${auction.model}`.toLowerCase().includes(search)
    )
    .map((auction) => serializeAuctionPublic(auction, now, { watchCount: watcherCounts.get(String(auction._id)) || 0 }));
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
    await maybeNotifyEndingSoon(auction.toObject(), req.user || null, now);
    res.json({
      auction: serializeAuctionPublic(auction.toObject(), now, { watchCount: await watchCountFor(auction._id) }),
      bids: bids.filter((bid) => bid.status === "valid").map(serializeBidPublic),
      serverNow: now.toISOString()
    });
  })
);

// Watch/unwatch, idempotent per watcher: watching twice counts once,
// unwatching when not watching changes nothing. The device keeps its
// own watchlist for display; this row is the real backend count.
// Identity (account or device token) is hashed, never returned.
export const watchAuction = withAuctionLock(
  asyncHandler(async (req, res) => {
    const auction = await loadAuction(req.params.id);
    if (auction.status === "draft" || auction.status === "cancelled") {
      throw new ApiError(404, "Bidding listing not found");
    }
    const watching = req.body?.watching !== false;
    const identity = watcherIdentity({
      user: req.user || null,
      deviceToken: req.body?.deviceToken,
      ip: req.ip,
      userAgent: req.headers["user-agent"]
    });
    const existing = await AuctionWatcher.find({
      auctionId: String(auction._id),
      watcherKey: identity.watcherKey
    });
    if (watching && !existing.length) {
      await AuctionWatcher.create({
        auctionId: String(auction._id),
        watcherKey: identity.watcherKey,
        userId: identity.userId
      });
    } else if (!watching && existing.length) {
      for (const row of existing) await row.deleteOne();
    } else if (watching && identity.userId && existing.length && !existing[0].userId) {
      // Same device later signed in: link the row so alerts can reach them.
      existing[0].userId = identity.userId;
      await existing[0].save();
    }
    const watchCount = await watchCountFor(auction._id);
    if (Number(auction.watchCount || 0) !== watchCount) {
      auction.watchCount = watchCount;
      await auction.save();
    }
    if (watching) await maybeNotifyEndingSoon(auction.toObject(), req.user || null);
    res.json({ watching, watchCount, serverNow: new Date().toISOString() });
  })
);

export const placeBid = withAuctionLock(
  asyncHandler(async (req, res) => {
    // Identity: signed-in bidders bid as their account (verified flag,
    // profile contact when available); guests bid unverified. Admin
    // account is refused inside resolveBidderIdentity (shill guard).
    const input = resolveBidderIdentity(validateBidInput(req.body || {}), req.user || null);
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

      assertBidderAllowed(data, req.user || null);
      if (!isBiddable(data, now)) {
        const status = effectiveStatus(data, now);
        throw new ApiError(
          409,
          status === "upcoming"
            ? "Bidding has not started yet for this listing"
            : "Bidding is already closed for this listing"
        );
      }

      // Ban matches the number OR the account, so a banned verified
      // bidder cannot dodge it by typing a different number.
      const ban = await client.query(
        `select id from ${BidderBan.qualifiedTable}
         where data->>'contact' = $1 or ($2 <> '' and data->>'userId' = $2) limit 1`,
        [input.contact, input.userId]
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

      let previousHighest = null;
      // Already highest: raising your own bid only inflates the price
      // (accidental double-tap or shill pattern). Wait to be outbid.
      if (data.highestBidId) {
        const highest = await client.query(
          `select data from ${Bid.qualifiedTable} where id = $1 limit 1`,
          [data.highestBidId]
        );
        const highestData = highest.rows.length ? parseRowData(highest.rows[0]) : null;
        previousHighest = highestData;
        if (
          highestData &&
          (highestData.contact === input.contact ||
            (input.userId && highestData.userId === input.userId))
        ) {
          throw new ApiError(409, "You are already the highest bidder on this listing. No need to bid again unless someone outbids you.");
        }
      }

      const bidId = newObjectId();
      const bidData = {
        _id: bidId,
        auctionId,
        bidderName: input.bidderName,
        contact: input.contact,
        messengerName: input.messengerName,
        userId: input.userId,
        verifiedAccount: input.verifiedAccount,
        contactSource: input.contactSource,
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
      const { endsAt, extended } = antiSnipeEndsAt(data.endsAt, now);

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

      // The bidder becomes a watcher (same device row the watch button
      // uses), and a signed-in previous highest bidder gets an outbid
      // alert. Guests see the outbid alert in their device watchlist.
      const identity = watcherIdentity({
        user: req.user || null,
        deviceToken: req.body?.deviceToken,
        ip: req.ip,
        userAgent: req.headers["user-agent"]
      });
      const existingWatch = await AuctionWatcher.find({
        auctionId,
        watcherKey: identity.watcherKey
      });
      if (!existingWatch.length) {
        await AuctionWatcher.create({ auctionId, watcherKey: identity.watcherKey, userId: identity.userId });
      } else if (identity.userId && !existingWatch[0].userId) {
        existingWatch[0].userId = identity.userId;
        await existingWatch[0].save();
      }
      if (previousHighest?.userId && previousHighest.userId !== input.userId) {
        await notifyBidding({
          userIds: [previousHighest.userId],
          type: "bidding_outbid",
          title: "You were outbid",
          message: `Someone bid ${pesoText(input.amount)} on ${data.title}. Bid again before it ends if you still want it.`,
          auctionId
        });
      }
      const watchCount = await watchCountFor(auctionId);

      res.status(201).json({
        message: extended
          ? "Bid placed. Bidding was extended by 2 minutes because the bid came in near the end."
          : input.verifiedAccount
            ? "Bid placed with your verified FixHub account. You are the highest bidder for now."
            : "Bid placed. You are the highest bidder for now. Keep your contact number reachable in case you win.",
        auction: serializeAuctionPublic(updated, now, { watchCount }),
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
  const [auctions, bids, watcherCounts] = await Promise.all([
    Auction.find({}),
    Bid.find({}),
    watcherCountsMap()
  ]);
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
    .map((auction) => serializeAuctionAdmin(auction, bidsByAuction.get(String(auction._id)) || [], now, { watchCount: watcherCounts.get(String(auction._id)) || 0 }));
  res.json({
    auctions: items,
    stats: summarizeAuctions(
      auctions.map((a) => a.toObject()),
      bids.map((b) => b.toObject()),
      now,
      watcherCounts
    ),
    categories: AUCTION_CATEGORIES,
    serverNow: now.toISOString()
  });
});

export const getAdminAuction = asyncHandler(async (req, res) => {
  const auction = await loadAuction(req.params.id);
  const bids = await bidsFor(auction._id);
  res.json({
    auction: serializeAuctionAdmin(auction.toObject(), bids, new Date(), {
      watchCount: await watchCountFor(auction._id)
    }),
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

// action: end_early | cancel | mark_sold | relist |
//         contact_winner | confirm_winner | mark_winner_no_reply |
//         mark_winner_declined | offer_next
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
      // Winner reply deadline starts now when there is a winner, so the
      // flow is already in pending_contact for the admin dashboard.
      let message = "Bidding ended early.";
      if (winner && !auction.winnerStatus) {
        const plan = planWinnerTransition(
          { ...auction.toObject(), endsAt: now },
          bids,
          "contact_winner",
          now
        );
        Object.assign(auction, plan.patch);
        message = `Bidding ended early. ${plan.message}`;
      }
      await auction.save();
      if (winner?.userId && auction.winnerStatus === "pending_contact") {
        await notifyBidding({
          userIds: [winner.userId],
          type: "bidding_winner",
          title: "You won the bidding",
          message: `You are the winning bidder for ${auction.title} at ${pesoText(winner.amount)}. Reply to FixHub within ${auction.winnerReplyHours} hours to set the meetup in Aurora, Isabela.`,
          auctionId: auction._id
        });
      }
      return res.json({ message, auction: serializeAuctionAdmin(auction.toObject(), bids, now) });
    }

    if (
      ["contact_winner", "confirm_winner", "mark_winner_no_reply", "mark_winner_declined", "offer_next"].includes(action)
    ) {
      const plan = planWinnerTransition(auction.toObject(), bids, action, now);
      Object.assign(auction, plan.patch);
      await auction.save();
      if (["contact_winner", "offer_next"].includes(action)) {
        const offered = bids.find((bid) => String(bid._id) === String(auction.offeredBidId || ""));
        if (offered?.userId) {
          await notifyBidding({
            userIds: [offered.userId],
            type: "bidding_winner",
            title: "You won the bidding",
            message: `You are the winning bidder for ${auction.title} at ${pesoText(offered.amount)}. Reply to FixHub within ${auction.winnerReplyHours} hours to set the meetup in Aurora, Isabela.`,
            auctionId: auction._id
          });
        }
      }
      return res.json({
        message: plan.message,
        auction: serializeAuctionAdmin(auction.toObject(), bids, now),
        templates: buildAuctionTemplates(auction.toObject(), bids),
        autoSend: false
      });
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
      // The buyer is whoever the unit is currently offered to (winner, or
      // next bidder after offer_next), else the highest valid bid.
      const offered =
        bids.find((bid) => String(bid._id) === String(auction.offeredBidId || "")) || null;
      const buyer = offered || winner;
      const soldPrice = req.body?.soldPrice
        ? Math.floor(Number(req.body.soldPrice))
        : buyer
          ? Number(buyer.amount)
          : null;
      if (!soldPrice || soldPrice <= 0) {
        throw new ApiError(400, "No winning bid yet. Enter the sold price, or wait for a bid.");
      }
      auction.status = "sold";
      auction.soldPrice = soldPrice;
      auction.soldAt = now;
      auction.winnerStatus = "sold";
      auction.winnerBidId = buyer ? String(buyer._id) : "";
      if (buyer && !auction.offeredBidId) auction.offeredBidId = String(buyer._id);
      if (new Date(auction.endsAt) > now) auction.endsAt = now;
      await auction.save();
      if (buyer?.userId) {
        await notifyBidding({
          userIds: [buyer.userId],
          type: "bidding_winner",
          title: "Bidding sold to you",
          message: `${auction.title} is marked sold to you for ${pesoText(soldPrice)}. FixHub will message you for the meetup in Aurora, Isabela. Test the unit before payment.`,
          auctionId: auction._id
        });
      }
      return res.json({ message: "Marked as sold. It now appears in the sold archive.", auction: serializeAuctionAdmin(auction.toObject(), bids, now) });
    }

    if (action === "relist") {
      const endsAt = req.body?.endsAt ? new Date(req.body.endsAt) : null;
      if (!endsAt || Number.isNaN(endsAt.getTime()) || endsAt <= now) {
        throw new ApiError(400, "Relist needs a new end date in the future");
      }
      if (endsAt.getTime() - now.getTime() < MIN_AUCTION_DURATION_MS) {
        throw new ApiError(400, "Bidding is long-term: a relisted listing must run at least 24 hours. Pick an end date at least a day from now.");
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
        requireAccount: Boolean(source.requireAccount),
        relistedFromId: String(source._id),
        createdBy: String(req.user?._id || "")
      });
      return res.status(201).json({
        message: "Relisted as a new bidding listing with a fresh end date.",
        auction: serializeAuctionAdmin(relisted.toObject(), [], now)
      });
    }

    throw new ApiError(400, "Unknown action. Use end_early, cancel, mark_sold, relist, contact_winner, confirm_winner, mark_winner_no_reply, mark_winner_declined, or offer_next.");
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
    // Voiding the bid the unit is offered to resets the winner flow; the
    // history entry stays (marked voided) so that contact is not
    // re-offered by offer_next / contact_winner picks the new highest.
    if (String(auction.offeredBidId || "") === String(bid._id) && auction.status !== "sold") {
      auction.winnerOfferHistory = (auction.winnerOfferHistory || []).map((entry) =>
        String(entry.bidId) === String(bid._id)
          ? { ...entry, status: "voided", resolvedAt: new Date().toISOString() }
          : entry
      );
      auction.winnerStatus = "";
      auction.offeredBidId = "";
      auction.winnerBidId = "";
      auction.winnerDeadlineAt = null;
      auction.winnerOfferedAt = null;
      auction.winnerConfirmedAt = null;
    }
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
    let userId = String(req.body?.userId || "").trim();
    let verifiedAccount = false;
    if (req.body?.bidId) {
      const bid = await Bid.findById(req.body.bidId);
      if (!bid) throw new ApiError(404, "Bid not found");
      contact = bid.contact;
      bidderName = bidderName || bid.bidderName;
      userId = userId || bid.userId || "";
      verifiedAccount = Boolean(bid.verifiedAccount);
    }
    if (!/^09\d{9}$/.test(contact)) {
      throw new ApiError(400, "A valid contact number (or a bid) is required to ban");
    }
    const bans = await BidderBan.find({});
    const existing = bans.find(
      (ban) => ban.contact === contact || (userId && ban.userId === userId)
    );
    if (existing) {
      return res.json({ message: "This bidder is already banned.", banned: true, contact, userId });
    }
    await BidderBan.create({
      contact,
      userId,
      verifiedAccount,
      bidderName,
      reason: String(req.body?.reason || "Bogus bidding").slice(0, 200)
    });
    res.status(201).json({
      message: userId
        ? "Bidder banned. This number and account can no longer place bids."
        : "Bidder banned. This number can no longer place bids.",
      banned: true,
      contact,
      userId
    });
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
        userId: plain.userId || "",
        verifiedAccount: Boolean(plain.verifiedAccount),
        bidderName: plain.bidderName || "",
        reason: plain.reason || "",
        createdAt: plain.createdAt
      };
    })
  });
});
