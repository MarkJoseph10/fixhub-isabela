// Bidding rules + serializers (Dec 30, 2026, MJ go).
//
// Core rules, fixed by MJ and enforced server-side:
// - Long-term bidding, not a short live auction: MJ sets the start/end
//   date per listing. No buy-now option anywhere.
// - Starting minimum bid is PHP 1,000. Every next bid must be at least
//   PHP 100 higher than the current highest bid.
// - Reserve price is optional and hidden: the amount never leaves the
//   admin API; public responses only carry reserveMet (true/false/null).
// - Anti-snipe: a bid in the last 2 minutes extends the end by 2 minutes.
// - No account needed to bid. Name + contact number required; contact
//   numbers are admin-only and never serialized publicly.
// - Countdowns use server time: every public response carries serverNow
//   and the client offsets its clock by it.
// Future items are deliberately NOT built here: auto-bid, bid alerts,
// deposit, GCash payment, delivery/shipping.

import { ApiError } from "../utils/ApiError.js";
import { normalizePhone } from "./repairOpsService.js";

export const MIN_STARTING_BID = 1000;
export const MIN_BID_INCREMENT = 100;
export const ANTI_SNIPE_WINDOW_MS = 2 * 60 * 1000;
export const ANTI_SNIPE_EXTENSION_MS = 2 * 60 * 1000;
// Long-term listings: "ending soon" means the final day.
export const ENDING_SOON_MS = 24 * 60 * 60 * 1000;
export const MAX_BID_AMOUNT = 10000000;

export const AUCTION_CATEGORIES = [
  { key: "phone", label: "Phones" },
  { key: "laptop", label: "Laptops" },
  { key: "computer", label: "Computers" },
  { key: "pc_parts", label: "PC parts" },
  { key: "repaired_unit", label: "Repaired units" }
];
const CATEGORY_KEYS = new Set(AUCTION_CATEGORIES.map((c) => c.key));

export const TRUST_BADGES = [
  "Tested by FixHub",
  "Real photos of the actual unit",
  "Meetup and test before payment",
  "Aurora, Isabela pickup"
];

export function pesoText(value) {
  return `₱${Number(value || 0).toLocaleString("en-PH")}`;
}

function trimText(value = "") {
  return String(value ?? "").trim();
}

function toDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// "Juan Dela Cruz" -> "Ju••• D." Public bid history never shows the full
// name and never shows any contact number.
export function maskBidderName(name) {
  const parts = trimText(name).split(/\s+/).filter(Boolean);
  if (!parts.length) return "Bidder";
  const first = parts[0];
  const maskedFirst =
    first.length <= 2 ? `${first[0]}•••` : `${first.slice(0, 2)}•••`;
  const lastInitial = parts.length > 1 ? ` ${parts[parts.length - 1][0].toUpperCase()}.` : "";
  return `${maskedFirst}${lastInitial}`;
}

// Derived display status from stored status + server time.
export function effectiveStatus(auction, now = new Date()) {
  const stored = auction.status || "draft";
  if (stored !== "live") return stored; // draft | cancelled | sold
  const startsAt = toDate(auction.startsAt);
  const endsAt = toDate(auction.endsAt);
  const t = now.getTime();
  if (startsAt && t < startsAt.getTime()) return "upcoming";
  if (endsAt && t >= endsAt.getTime()) return "ended";
  if (endsAt && endsAt.getTime() - t <= ENDING_SOON_MS) return "ending_soon";
  return "live";
}

export function isBiddable(auction, now = new Date()) {
  const status = effectiveStatus(auction, now);
  return status === "live" || status === "ending_soon";
}

export function minimumNextBid(auction) {
  const current = Number(auction.currentBid || 0);
  return current > 0
    ? current + MIN_BID_INCREMENT
    : Math.max(MIN_STARTING_BID, Number(auction.startingBid || MIN_STARTING_BID));
}

export function reserveMet(auction) {
  const reserve = Number(auction.reservePrice || 0);
  if (!reserve) return null;
  return Number(auction.currentBid || 0) >= reserve;
}

function cleanPairs(value, labelKey, valueKey, max = 30) {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, max)
    .map((entry) => ({
      [labelKey]: trimText(entry?.[labelKey]).slice(0, 80),
      [valueKey]: trimText(entry?.[valueKey]).slice(0, 200)
    }))
    .filter((entry) => entry[labelKey] || entry[valueKey]);
}

function cleanPhotos(value) {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 12)
    .map((entry) =>
      typeof entry === "string"
        ? { url: trimText(entry), alt: "" }
        : { url: trimText(entry?.url), alt: trimText(entry?.alt).slice(0, 160) }
    )
    .filter((entry) => /^https?:\/\//i.test(entry.url) || entry.url.startsWith("/uploads/"));
}

// Validate + normalize an admin create/edit payload. `existing` is the
// stored auction on edit (null on create); `hasBids` locks the starting
// bid once bidding has started so early bidders are never repriced.
export function validateAuctionInput(body = {}, { existing = null, hasBids = false } = {}) {
  const pick = (field, fallback = "") =>
    field in body ? body[field] : existing ? existing[field] : fallback;

  const title = trimText(pick("title")).slice(0, 160);
  if (!title) throw new ApiError(400, "Listing title is required");

  const category = trimText(pick("category", "phone"));
  if (!CATEGORY_KEYS.has(category)) {
    throw new ApiError(400, "Category must be phone, laptop, computer, pc_parts, or repaired_unit");
  }

  const startingBid = Math.floor(Number(pick("startingBid", MIN_STARTING_BID)));
  if (!Number.isFinite(startingBid) || startingBid < MIN_STARTING_BID) {
    throw new ApiError(400, `Starting bid must be at least ${pesoText(MIN_STARTING_BID)}`);
  }
  if (hasBids && existing && startingBid !== Number(existing.startingBid)) {
    throw new ApiError(409, "Starting bid cannot change after the first bid");
  }

  const reserveRaw = pick("reservePrice", null);
  const reservePrice =
    reserveRaw === null || reserveRaw === "" || reserveRaw === undefined
      ? null
      : Math.floor(Number(reserveRaw));
  if (reservePrice !== null && (!Number.isFinite(reservePrice) || reservePrice < startingBid)) {
    throw new ApiError(400, "Reserve price must be empty or at least the starting bid");
  }
  if (hasBids && existing && reservePrice !== (existing.reservePrice ?? null)) {
    throw new ApiError(409, "Reserve price cannot change after the first bid");
  }

  const startsAt = toDate(pick("startsAt")) || (existing ? toDate(existing.startsAt) : new Date());
  const endsAt = toDate(pick("endsAt"));
  if (!endsAt) throw new ApiError(400, "End date is required. MJ sets the bidding duration per listing.");
  if (endsAt.getTime() <= startsAt.getTime()) {
    throw new ApiError(400, "End date must be after the start date");
  }
  if (!existing && endsAt.getTime() <= Date.now()) {
    throw new ApiError(400, "End date must be in the future");
  }
  // Long-term bidding integrity: after bids, the end can only move later,
  // never earlier (extension is fine, cutting bidders short is not).
  if (hasBids && existing && endsAt.getTime() < new Date(existing.endsAt).getTime()) {
    throw new ApiError(409, "End date cannot be shortened after the first bid. Extend it, or cancel the listing.");
  }

  const winnerReplyHours = Math.floor(Number(pick("winnerReplyHours", 24)));
  if (!Number.isFinite(winnerReplyHours) || winnerReplyHours < 1 || winnerReplyHours > 168) {
    throw new ApiError(400, "Winner reply deadline must be between 1 and 168 hours");
  }

  const status = trimText(pick("status", existing ? existing.status : "live"));
  if (hasBids && existing?.status === "live" && status === "draft") {
    throw new ApiError(409, "A live listing with bids cannot go back to draft. Cancel it instead.");
  }
  if (!["draft", "live"].includes(status) && !(existing && status === existing.status)) {
    throw new ApiError(400, "Status must be draft or live. Use cancel / mark sold for the rest.");
  }

  const videoUrl = trimText(pick("videoUrl"));
  if (videoUrl && !/^https?:\/\//i.test(videoUrl)) {
    throw new ApiError(400, "Video link must start with http:// or https://");
  }

  return {
    title,
    category,
    brand: trimText(pick("brand")).slice(0, 80),
    model: trimText(pick("model")).slice(0, 120),
    description: trimText(pick("description")).slice(0, 4000),
    condition: trimText(pick("condition")).slice(0, 1000),
    repairedIssue: trimText(pick("repairedIssue")).slice(0, 1000),
    repairHistory: trimText(pick("repairHistory")).slice(0, 2000),
    honestDefects: trimText(pick("honestDefects")).slice(0, 2000),
    warrantyNote: trimText(pick("warrantyNote")).slice(0, 500),
    specs: cleanPairs(pick("specs", []), "label", "value"),
    testResults: cleanPairs(pick("testResults", []), "label", "result"),
    photos: cleanPhotos(pick("photos", [])),
    videoUrl,
    startingBid,
    reservePrice,
    startsAt,
    endsAt,
    winnerReplyHours,
    status
  };
}

export function validateBidInput(body = {}) {
  const bidderName = trimText(body.name || body.bidderName).slice(0, 80);
  if (bidderName.length < 2) throw new ApiError(400, "Your name is required to bid");
  const contact = normalizePhone(body.contact || body.contactNumber);
  if (!/^09\d{9}$/.test(contact)) {
    throw new ApiError(400, "A valid Philippine mobile number is required (09xxxxxxxxx)");
  }
  const amount = Math.floor(Number(body.amount));
  if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_BID_AMOUNT) {
    throw new ApiError(400, "Bid amount must be a valid peso amount");
  }
  return {
    bidderName,
    contact,
    messengerName: trimText(body.messengerName).slice(0, 80),
    amount
  };
}

// Public shape: no reserve amount, no contact data, no internal ids
// beyond the listing id needed for the share link.
export function serializeAuctionPublic(auction, now = new Date()) {
  const status = effectiveStatus(auction, now);
  return {
    _id: String(auction._id),
    title: auction.title,
    category: auction.category,
    brand: auction.brand || "",
    model: auction.model || "",
    description: auction.description || "",
    condition: auction.condition || "",
    repairedIssue: auction.repairedIssue || "",
    repairHistory: auction.repairHistory || "",
    honestDefects: auction.honestDefects || "",
    warrantyNote: auction.warrantyNote || "",
    specs: auction.specs || [],
    testResults: auction.testResults || [],
    photos: auction.photos || [],
    videoUrl: auction.videoUrl || "",
    startingBid: Number(auction.startingBid),
    currentBid: auction.currentBid ? Number(auction.currentBid) : null,
    minimumNextBid: minimumNextBid(auction),
    bidIncrement: MIN_BID_INCREMENT,
    bidCount: Number(auction.bidCount || 0),
    reserveMet: reserveMet(auction),
    status,
    startsAt: toDate(auction.startsAt)?.toISOString() || null,
    endsAt: toDate(auction.endsAt)?.toISOString() || null,
    winnerReplyHours: Number(auction.winnerReplyHours || 24),
    viewCount: Number(auction.viewCount || 0),
    watchCount: Number(auction.watchCount || 0),
    soldPrice: auction.soldPrice ? Number(auction.soldPrice) : null,
    soldAt: toDate(auction.soldAt)?.toISOString() || null,
    trustBadges: TRUST_BADGES,
    createdAt: toDate(auction.createdAt)?.toISOString() || null
  };
}

export function serializeBidPublic(bid) {
  return {
    _id: String(bid._id),
    bidder: maskBidderName(bid.bidderName),
    amount: Number(bid.amount),
    status: bid.status,
    createdAt: toDate(bid.createdAt)?.toISOString() || null
  };
}

// Admin shape: everything, including reserve and winner contact.
export function serializeAuctionAdmin(auction, bids = [], now = new Date()) {
  const valid = bids
    .filter((bid) => bid.status === "valid")
    .sort((a, b) => Number(b.amount) - Number(a.amount));
  const winner = valid[0] || null;
  const nextBidder = valid.find((bid) => winner && bid.contact !== winner.contact) || null;
  const contactOf = (bid) =>
    bid
      ? {
          bidId: String(bid._id),
          name: bid.bidderName,
          contact: bid.contact,
          messengerName: bid.messengerName || "",
          amount: Number(bid.amount),
          createdAt: toDate(bid.createdAt)?.toISOString() || null
        }
      : null;
  return {
    ...serializeAuctionPublic(auction, now),
    storedStatus: auction.status,
    reservePrice: auction.reservePrice ? Number(auction.reservePrice) : null,
    highestBidId: auction.highestBidId || "",
    winnerBidId: auction.winnerBidId || "",
    relistedFromId: auction.relistedFromId || "",
    winner: contactOf(winner),
    nextBidder: contactOf(nextBidder)
  };
}

export function serializeBidAdmin(bid) {
  return {
    _id: String(bid._id),
    auctionId: String(bid.auctionId),
    bidderName: bid.bidderName,
    contact: bid.contact,
    messengerName: bid.messengerName || "",
    amount: Number(bid.amount),
    status: bid.status,
    voidReason: bid.voidReason || "",
    createdAt: toDate(bid.createdAt)?.toISOString() || null
  };
}

// Copy-only Messenger/SMS templates. Nothing is auto-sent.
export function buildAuctionTemplates(auction, bids = []) {
  const valid = bids
    .filter((bid) => bid.status === "valid")
    .sort((a, b) => Number(b.amount) - Number(a.amount));
  const winner = valid[0] || null;
  const next = valid.find((bid) => winner && bid.contact !== winner.contact) || null;
  const hours = Number(auction.winnerReplyHours || 24);
  const templates = [];
  if (winner) {
    templates.push({
      key: "winner",
      label: "Message the winner",
      text:
        `Hi ${winner.bidderName}! You won the FixHub Isabela bidding for ${auction.title} ` +
        `with a bid of ${pesoText(winner.amount)}. Please reply within ${hours} hours to set the meetup. ` +
        `Pickup is in Aurora, Isabela. You can test the unit first before payment. Thank you!`
    });
  }
  if (next) {
    templates.push({
      key: "next_bidder",
      label: "Offer to next highest bidder",
      text:
        `Hi ${next.bidderName}! The highest bidder for ${auction.title} did not reply in time, ` +
        `so we are offering it to you at your bid of ${pesoText(next.amount)}. ` +
        `Pickup is in Aurora, Isabela. You can test the unit first before payment. Please reply if you still want it.`
    });
  }
  templates.push({
    key: "share_post",
    label: "Facebook share post",
    text:
      `Bidding open: ${auction.title} at FixHub Isabela. ` +
      `Starting bid ${pesoText(auction.startingBid)}, current bid ` +
      `${auction.currentBid ? pesoText(auction.currentBid) : "none yet"}. ` +
      `No account needed to bid. Meetup in Aurora, Isabela, test the unit before payment.`
  });
  return templates;
}

export function summarizeAuctions(auctions = [], bids = [], now = new Date()) {
  const byStatus = {};
  const byCategory = {};
  let totalViews = 0;
  let totalWatchers = 0;
  let soldTotal = 0;
  let endedCount = 0;
  let soldCount = 0;
  for (const auction of auctions) {
    const status = effectiveStatus(auction, now);
    byStatus[status] = (byStatus[status] || 0) + 1;
    const cat = (byCategory[auction.category] ||= { listings: 0, bids: 0, sold: 0, soldTotal: 0 });
    cat.listings += 1;
    cat.bids += Number(auction.bidCount || 0);
    totalViews += Number(auction.viewCount || 0);
    totalWatchers += Number(auction.watchCount || 0);
    if (status === "ended" || status === "sold") endedCount += 1;
    if (status === "sold") {
      soldCount += 1;
      soldTotal += Number(auction.soldPrice || 0);
      cat.sold += 1;
      cat.soldTotal += Number(auction.soldPrice || 0);
    }
  }
  const validBids = bids.filter((bid) => bid.status === "valid");
  const bestCategory =
    Object.entries(byCategory).sort((a, b) => b[1].bids - a[1].bids)[0]?.[0] || null;
  return {
    totalListings: auctions.length,
    byStatus,
    byCategory,
    bestCategory,
    totalBids: validBids.length,
    totalViews,
    totalWatchers,
    soldCount,
    soldTotal,
    // Sold out of everything that finished (ended + sold).
    conversionRate: endedCount ? Math.round((soldCount / endedCount) * 1000) / 10 : null,
    unsoldEnded: auctions
      .filter((auction) => effectiveStatus(auction, now) === "ended")
      .map((auction) => String(auction._id))
  };
}
