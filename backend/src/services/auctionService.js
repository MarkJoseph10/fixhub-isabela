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
// - Guest bidding by default (name + contact number; contact numbers are
//   admin-only and never serialized publicly). Phase 2 anti-bogus, no paid
//   SMS/OTP: a signed-in bidder is flagged verifiedAccount with identity
//   from the account, guest bids are flagged unverified for admin, and
//   admin can set requireAccount per listing (default off). Honeypot +
//   form-timing checks and stricter rate limits (rateLimit.js) slow bots.
// - Minimum listing duration is 24 hours (long-term bidding; a 1-minute
//   listing is rejected). MJ-confirmable floor, see MIN_AUCTION_DURATION_MS.
// - Winner flow: contact_winner starts the reply deadline
//   (winnerReplyHours, admin-set per listing), then confirm / no_reply /
//   declined, then offer_next offers the next distinct bidder with a fresh
//   deadline. Nothing is auto-sent; admin messages the bidder manually.
// - Countdowns use server time: every public response carries serverNow
//   and the client offsets its clock by it.
// Watcher alerts (Jan 1, 2027): real watcher rows, count-only public,
// signed-in watchers get outbid / ending-soon / winner notifications;
// guests get in-app alerts on their device watchlist. Still NOT built:
// auto-bid, deposit, GCash payment, delivery/shipping.

import { createHash } from "node:crypto";
import { ApiError } from "../utils/ApiError.js";
import { normalizePhone } from "./repairOpsService.js";

export const MIN_STARTING_BID = 1000;
export const MIN_BID_INCREMENT = 100;
export const ANTI_SNIPE_WINDOW_MS = 2 * 60 * 1000;
export const ANTI_SNIPE_EXTENSION_MS = 2 * 60 * 1000;
// Long-term listings: "ending soon" means the final day.
export const ENDING_SOON_MS = 24 * 60 * 60 * 1000;
export const MAX_BID_AMOUNT = 10000000;
// Long-term bidding floor: a live listing must run at least 24 hours from
// its start. Drafts may be shorter while admin prepares them; publishing
// (status live) enforces the floor. Flagged for MJ to confirm.
export const MIN_AUCTION_DURATION_MS = 24 * 60 * 60 * 1000;
export const WINNER_STATUSES = ["", "pending_contact", "confirmed", "no_reply", "declined", "sold"];
// A bid submitted faster than a human can read + type the form is a bot.
export const MIN_BID_FORM_MS = 1500;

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

// Real watcher identity, hashed before storage. Signed-in watchers key
// on their device token (account id is linked on the row for alerts);
// device token kept on their phone/browser. Old clients that send no
// token fall back to IP + user-agent, which is still idempotent per
// device instead of the old blind +/- counter anyone could inflate.
// The raw token/account id is never stored in the watcher row key and
// never leaves the server; responses carry only the count.
export function watcherIdentity({ user = null, deviceToken = "", ip = "", userAgent = "" } = {}) {
  const userId = user?._id ? String(user._id) : "";
  const token = String(deviceToken || "").trim();
  // Device token first: the same phone watching as guest, then signing
  // in, stays ONE watcher (the row just gains the userId for alerts).
  const raw = /^[A-Za-z0-9_-]{16,128}$/.test(token)
    ? `device:${token}`
    : userId
      ? `user:${userId}`
      : `anon:${String(ip || "unknown")}|${String(userAgent || "").slice(0, 200)}`;
  return {
    watcherKey: createHash("sha256").update(raw).digest("hex"),
    userId
  };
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
    .filter((entry) => /^https?:\/\//i.test(entry.url) || entry.url.startsWith("/uploads/") || entry.url.startsWith("/api/media/"));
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
  if (hasBids && existing && winnerReplyHours !== Number(existing.winnerReplyHours || 24)) {
    throw new ApiError(409, "Winner reply deadline cannot change after the first bid. Bidders bid under the shown deadline.");
  }

  const requireAccountRaw = pick("requireAccount", false);
  const requireAccount =
    requireAccountRaw === true || requireAccountRaw === "true" || requireAccountRaw === 1;
  if (hasBids && existing && requireAccount !== Boolean(existing.requireAccount)) {
    throw new ApiError(409, "Account requirement cannot change after the first bid");
  }

  const status = trimText(pick("status", existing ? existing.status : "live"));
  if (hasBids && existing?.status === "live" && status === "draft") {
    throw new ApiError(409, "A live listing with bids cannot go back to draft. Cancel it instead.");
  }
  if (!["draft", "live"].includes(status) && !(existing && status === existing.status)) {
    throw new ApiError(400, "Status must be draft or live. Use cancel / mark sold for the rest.");
  }
  // Long-term floor, live listings only. An already-live listing being
  // edited after bids keeps its original start, so extending the end
  // still passes; shortening below the floor does not.
  if (status === "live" && endsAt.getTime() - startsAt.getTime() < MIN_AUCTION_DURATION_MS) {
    throw new ApiError(
      400,
      "Bidding is long-term: a live listing must run at least 24 hours from its start. Move the end date later, or save it as a draft."
    );
  }

  // Internal storage only: uploaded videos come back as a signed
  // /api/media/ path (or Cloudinary https). Legacy external video
  // links already stored keep working; the UI only adds videos with
  // the Add video button, never a pasted link.
  const videoUrl = trimText(pick("videoUrl"));
  if (videoUrl && !/^https?:\/\//i.test(videoUrl) && !videoUrl.startsWith("/api/media/") && !videoUrl.startsWith("/uploads/")) {
    throw new ApiError(400, "That video could not be saved. Please add the video again.");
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
    requireAccount,
    status
  };
}

export function validateBidInput(body = {}, now = new Date()) {
  // Honeypot: the real form renders this field hidden and empty; only a
  // bot filling every field sends a value. Generic message on purpose.
  if (trimText(body.website || body.companyWebsite || body.hpWebsite)) {
    throw new ApiError(400, "Your bid was not accepted. Please check the form and try again.");
  }
  // Timing: the form sends when it was opened. Missing value is allowed
  // (older clients / API), an impossibly fast submit is not.
  const formStartedAt = Number(body.formStartedAt || 0);
  if (formStartedAt > 0 && now.getTime() - formStartedAt < MIN_BID_FORM_MS) {
    throw new ApiError(429, "Please take a moment to check your bid, then try again.");
  }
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

// Who is bidding, anti-bogus edition. Signed-in: identity from the
// account (typed name is ignored so it cannot be spoofed), contact from
// the profile when it holds a valid mobile, otherwise the typed number
// (contactSource says which). Guest: typed name + number, unverified.
// The shop admin account can never bid on its own listings (shill guard);
// MJ tests bidding signed out or as a customer account.
export function resolveBidderIdentity(input, user = null) {
  if (!user) {
    return { ...input, userId: "", verifiedAccount: false, contactSource: "entered" };
  }
  if (user.role === "admin") {
    throw new ApiError(403, "The FixHub admin account cannot bid on its own listings. Sign out or use a customer account to test bidding.");
  }
  const accountName =
    trimText(user.name) ||
    trimText(`${trimText(user.firstName)} ${trimText(user.lastName)}`) ||
    input.bidderName;
  const profileContact = normalizePhone(user.phone || user.contactNumber || "");
  const useProfile = /^09\d{9}$/.test(profileContact);
  return {
    ...input,
    bidderName: accountName.slice(0, 80),
    contact: useProfile ? profileContact : input.contact,
    userId: String(user._id || ""),
    verifiedAccount: true,
    contactSource: useProfile ? "account_profile" : "entered"
  };
}

export function assertBidderAllowed(auction, user = null) {
  if (auction?.requireAccount && !user) {
    throw new ApiError(401, "This listing requires a FixHub account to bid. Please sign in, then place your bid.");
  }
}

// Anti-snipe as a pure step so it is unit-testable without a live listing
// that ends in a minute (the 24h floor forbids creating one).
export function antiSnipeEndsAt(endsAt, now = new Date()) {
  const end = toDate(endsAt);
  if (!end) return { endsAt: end, extended: false };
  if (end.getTime() - now.getTime() <= ANTI_SNIPE_WINDOW_MS) {
    return { endsAt: new Date(end.getTime() + ANTI_SNIPE_EXTENSION_MS), extended: true };
  }
  return { endsAt: end, extended: false };
}

// --- Winner contact flow (pure transitions, controller persists) --------
export function sortedValidBids(bids = []) {
  return bids
    .filter((bid) => bid.status === "valid")
    .sort((a, b) => Number(b.amount) - Number(a.amount) || new Date(a.createdAt) - new Date(b.createdAt));
}

function offerHistory(auction) {
  return Array.isArray(auction.winnerOfferHistory) ? auction.winnerOfferHistory : [];
}

// Next bidder to offer: highest valid bid from someone who has not
// already been offered the unit (by bid id or contact number).
export function nextOfferCandidate(auction, bids = []) {
  const history = offerHistory(auction);
  const offeredBidIds = new Set(history.map((entry) => String(entry.bidId || "")));
  if (auction.offeredBidId) offeredBidIds.add(String(auction.offeredBidId));
  const offeredContacts = new Set(history.map((entry) => String(entry.contact || "")).filter(Boolean));
  const offeredBid = bids.find((bid) => String(bid._id) === String(auction.offeredBidId || ""));
  if (offeredBid?.contact) offeredContacts.add(String(offeredBid.contact));
  return (
    sortedValidBids(bids).find(
      (bid) => !offeredBidIds.has(String(bid._id)) && !offeredContacts.has(String(bid.contact || ""))
    ) || null
  );
}

function offerPatch(auction, bid, now, history) {
  const hours = Number(auction.winnerReplyHours || 24);
  return {
    winnerStatus: "pending_contact",
    offeredBidId: String(bid._id),
    winnerBidId: String(bid._id),
    winnerOfferedAt: now,
    winnerDeadlineAt: new Date(now.getTime() + hours * 60 * 60 * 1000),
    winnerConfirmedAt: null,
    winnerOfferHistory: [
      ...history,
      {
        bidId: String(bid._id),
        contact: bid.contact || "",
        name: bid.bidderName || "",
        amount: Number(bid.amount),
        status: "pending_contact",
        offeredAt: now.toISOString(),
        deadlineAt: new Date(now.getTime() + hours * 60 * 60 * 1000).toISOString()
      }
    ]
  };
}

function resolveCurrentOffer(auction, status, now) {
  const history = offerHistory(auction).map((entry) =>
    String(entry.bidId) === String(auction.offeredBidId || "") && entry.status === "pending_contact"
      ? { ...entry, status, resolvedAt: now.toISOString() }
      : entry
  );
  return history;
}

// action: contact_winner | confirm_winner | mark_winner_no_reply |
//         mark_winner_declined | offer_next
// Returns { patch, offeredBid, message }. Deadline starts when admin
// starts contact (or offers the next bidder), not at the end time, so
// the bidder always gets the full reply window MJ set on the listing.
export function planWinnerTransition(auction, bids = [], action, now = new Date()) {
  const status = effectiveStatus(auction, now);
  if (auction.status === "sold" || auction.winnerStatus === "sold") {
    throw new ApiError(409, "This listing is already sold");
  }
  if (status !== "ended") {
    throw new ApiError(409, "Winner contact starts after bidding ends. End the listing first if needed.");
  }
  const current = auction.winnerStatus || "";
  const offeredBid = bids.find((bid) => String(bid._id) === String(auction.offeredBidId || "")) || null;

  if (action === "contact_winner") {
    if (current) throw new ApiError(409, `Winner contact already started (${current}). Use offer to next bidder if they do not reply.`);
    const winner = sortedValidBids(bids)[0] || null;
    if (!winner) throw new ApiError(409, "No valid bids yet, so there is no winner to contact. Relist instead.");
    return {
      patch: offerPatch(auction, winner, now, offerHistory(auction)),
      offeredBid: winner,
      message: `Winner contact started. ${winner.bidderName} has ${Number(auction.winnerReplyHours || 24)} hours to reply. Message them manually, nothing was auto-sent.`
    };
  }

  if (action === "confirm_winner") {
    if (current !== "pending_contact" || !offeredBid) {
      throw new ApiError(409, "Only a bidder waiting on contact can be confirmed");
    }
    return {
      patch: {
        winnerStatus: "confirmed",
        winnerConfirmedAt: now,
        winnerOfferHistory: resolveCurrentOffer(auction, "confirmed", now)
      },
      offeredBid,
      message: `${offeredBid.bidderName} confirmed. Mark the listing sold after meetup and payment.`
    };
  }

  if (action === "mark_winner_no_reply" || action === "mark_winner_declined") {
    const nextStatus = action === "mark_winner_no_reply" ? "no_reply" : "declined";
    const allowed = nextStatus === "no_reply" ? ["pending_contact"] : ["pending_contact", "confirmed"];
    if (!allowed.includes(current) || !offeredBid) {
      throw new ApiError(409, `Cannot mark ${nextStatus} from the current winner state (${current || "not started"})`);
    }
    return {
      patch: {
        winnerStatus: nextStatus,
        winnerOfferHistory: resolveCurrentOffer(auction, nextStatus, now)
      },
      offeredBid,
      message:
        nextStatus === "no_reply"
          ? "Marked as no reply. You can now offer the unit to the next bidder, or relist."
          : "Marked as declined. You can now offer the unit to the next bidder, or relist."
    };
  }

  if (action === "offer_next") {
    const deadlinePassed =
      current === "pending_contact" &&
      auction.winnerDeadlineAt &&
      new Date(auction.winnerDeadlineAt).getTime() <= now.getTime();
    if (!["no_reply", "declined"].includes(current) && !deadlinePassed) {
      throw new ApiError(
        409,
        current === "pending_contact"
          ? "The current bidder still has time to reply. Wait for the deadline, or mark no reply / declined first."
          : "Start winner contact first, then offer to the next bidder if they do not reply."
      );
    }
    const history = deadlinePassed ? resolveCurrentOffer(auction, "no_reply", now) : offerHistory(auction);
    const candidate = nextOfferCandidate({ ...auction, winnerOfferHistory: history }, bids);
    if (!candidate) {
      throw new ApiError(409, "No next bidder left to offer. Relist the unit instead.");
    }
    return {
      patch: offerPatch(auction, candidate, now, history),
      offeredBid: candidate,
      message: `Offered to the next bidder, ${candidate.bidderName}, at ${pesoText(candidate.amount)}. They have ${Number(auction.winnerReplyHours || 24)} hours to reply. Message them manually, nothing was auto-sent.`
    };
  }

  throw new ApiError(400, "Unknown winner action. Use contact_winner, confirm_winner, mark_winner_no_reply, mark_winner_declined, or offer_next.");
}

// Public shape: no reserve amount, no contact data, no internal ids
// beyond the listing id needed for the share link.
export function serializeAuctionPublic(auction, now = new Date(), { watchCount } = {}) {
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
    requireAccount: Boolean(auction.requireAccount),
    viewCount: Number(auction.viewCount || 0),
    watchCount: Number(watchCount ?? auction.watchCount ?? 0),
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
    // Trust signal only; no account id, name, or contact ever goes public.
    verifiedAccount: Boolean(bid.verifiedAccount),
    amount: Number(bid.amount),
    status: bid.status,
    createdAt: toDate(bid.createdAt)?.toISOString() || null
  };
}

// Admin shape: everything, including reserve and winner contact.
export function serializeAuctionAdmin(auction, bids = [], now = new Date(), { watchCount } = {}) {
  const valid = sortedValidBids(bids);
  const highest = valid[0] || null;
  // Once the winner flow starts, "winner" is who the unit is offered to
  // (may be the next bidder after offer_next), not the original highest.
  const offered =
    bids.find((bid) => String(bid._id) === String(auction.offeredBidId || "")) || null;
  const winner = offered || highest;
  const nextBidder = nextOfferCandidate(auction, bids);
  const contactOf = (bid) =>
    bid
      ? {
          bidId: String(bid._id),
          name: bid.bidderName,
          contact: bid.contact,
          messengerName: bid.messengerName || "",
          amount: Number(bid.amount),
          verifiedAccount: Boolean(bid.verifiedAccount),
          userId: bid.userId || "",
          contactSource: bid.contactSource || "entered",
          createdAt: toDate(bid.createdAt)?.toISOString() || null
        }
      : null;
  return {
    ...serializeAuctionPublic(auction, now, { watchCount }),
    storedStatus: auction.status,
    reservePrice: auction.reservePrice ? Number(auction.reservePrice) : null,
    highestBidId: auction.highestBidId || "",
    winnerBidId: auction.winnerBidId || "",
    relistedFromId: auction.relistedFromId || "",
    winnerStatus: auction.winnerStatus || "",
    winnerDeadlineAt: toDate(auction.winnerDeadlineAt)?.toISOString() || null,
    winnerOfferedAt: toDate(auction.winnerOfferedAt)?.toISOString() || null,
    winnerConfirmedAt: toDate(auction.winnerConfirmedAt)?.toISOString() || null,
    offeredBidId: auction.offeredBidId || "",
    winnerOfferHistory: offerHistory(auction),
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
    userId: bid.userId || "",
    verifiedAccount: Boolean(bid.verifiedAccount),
    contactSource: bid.contactSource || "entered",
    amount: Number(bid.amount),
    status: bid.status,
    voidReason: bid.voidReason || "",
    createdAt: toDate(bid.createdAt)?.toISOString() || null
  };
}

// Copy-only Messenger/SMS templates. Nothing is auto-sent.
export function buildAuctionTemplates(auction, bids = []) {
  const valid = sortedValidBids(bids);
  const offered =
    bids.find((bid) => String(bid._id) === String(auction.offeredBidId || "")) || null;
  const winner = offered || valid[0] || null;
  const next = nextOfferCandidate(auction, bids);
  const hours = Number(auction.winnerReplyHours || 24);
  const templates = [];
  if (winner) {
    templates.push({
      key: "winner",
      label: "Message the winner",
      text:
        `Hi ${winner.bidderName}! You won the FixHub Isabela bidding for ${auction.title} ` +
        `with a bid of ${pesoText(winner.amount)}. Please reply within ${hours} hours` +
        `${auction.winnerDeadlineAt ? ` (until ${new Date(auction.winnerDeadlineAt).toLocaleString("en-PH", { timeZone: "Asia/Manila" })})` : ""} to set the meetup. ` +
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
      `${auction.requireAccount ? "Sign in to your FixHub account to bid." : "No account needed to bid."} Meetup in Aurora, Isabela, test the unit before payment.`
  });
  return templates;
}

export function summarizeAuctions(auctions = [], bids = [], now = new Date(), watcherCounts = null) {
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
    totalWatchers += Number(watcherCounts?.get(String(auction._id)) ?? auction.watchCount ?? 0);
    if (status === "ended" || status === "sold") endedCount += 1;
    if (status === "sold") {
      soldCount += 1;
      soldTotal += Number(auction.soldPrice || 0);
      cat.sold += 1;
      cat.soldTotal += Number(auction.soldPrice || 0);
    }
  }
  const validBids = bids.filter((bid) => bid.status === "valid");
  const verifiedBids = validBids.filter((bid) => bid.verifiedAccount).length;
  const pendingWinnerContacts = auctions.filter(
    (auction) => auction.winnerStatus === "pending_contact"
  ).length;
  const bestCategory =
    Object.entries(byCategory).sort((a, b) => b[1].bids - a[1].bids)[0]?.[0] || null;
  return {
    totalListings: auctions.length,
    byStatus,
    byCategory,
    bestCategory,
    totalBids: validBids.length,
    verifiedBids,
    unverifiedBids: validBids.length - verifiedBids,
    pendingWinnerContacts,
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
