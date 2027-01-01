// Phase 2 anti-bogus bidding + booking confirmation (local only).
// Guest bidding stays the default; signed-in bidders are verified,
// admin can require an account per listing, honeypot/timing + multi-key
// rate limits slow bots, live listings run at least 24 hours, and the
// winner flow is contact -> confirm/no-reply/declined -> offer_next with
// a per-listing reply deadline. Booking confirmation/no-show/deposit
// state is admin-set with no assumed deposit amount. pg-mem only.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import test from "node:test";

process.env.NODE_ENV = "test";

const DAY = 86400000;

test("pure: min duration, requireAccount, identity, honeypot/timing, anti-snipe", async () => {
  const svc = await import("../src/services/auctionService.js");
  const start = new Date(Date.now() + DAY); // relative: fixed dates rot

  // 1-minute / 1-hour live listings are rejected; draft may be short;
  // exactly 24 hours live is allowed.
  assert.throws(
    () =>
      svc.validateAuctionInput({
        title: "Short", category: "phone", startingBid: 1000, status: "live",
        startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 3600000).toISOString()
      }),
    /at least 24 hours/
  );
  const draft = svc.validateAuctionInput({
    title: "Short draft", category: "phone", startingBid: 1000, status: "draft",
    startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 3600000).toISOString()
  });
  assert.equal(draft.status, "draft");
  assert.equal(draft.requireAccount, false, "guest bidding is the default");
  const live = svc.validateAuctionInput({
    title: "Long", category: "phone", startingBid: 1000, status: "live",
    startsAt: start.toISOString(), endsAt: new Date(start.getTime() + DAY).toISOString(),
    requireAccount: true, winnerReplyHours: 12
  });
  assert.equal(live.requireAccount, true);
  assert.equal(live.winnerReplyHours, 12);
  // Rules lock after the first bid.
  assert.throws(
    () =>
      svc.validateAuctionInput(
        { title: "Long", category: "phone", startingBid: 1000, status: "live",
          startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 2 * DAY).toISOString(),
          requireAccount: false, winnerReplyHours: 12 },
        { existing: { ...live, status: "live" }, hasBids: true }
      ),
    /Account requirement cannot change/
  );

  // requireAccount blocks guests only.
  assert.throws(() => svc.assertBidderAllowed({ requireAccount: true }, null), /requires a FixHub account/);
  svc.assertBidderAllowed({ requireAccount: true }, { _id: "u1", role: "customer" });
  svc.assertBidderAllowed({ requireAccount: false }, null);

  // Identity: guest unverified; account name cannot be spoofed, profile
  // contact wins; account without a mobile keeps the typed number.
  const input = { bidderName: "Typed Name", contact: "09170000000", messengerName: "", amount: 1000 };
  assert.deepEqual(svc.resolveBidderIdentity(input, null), {
    ...input, userId: "", verifiedAccount: false, contactSource: "entered"
  });
  const verified = svc.resolveBidderIdentity(input, {
    _id: "u1", role: "customer", name: "Real Account", phone: "+639178889999"
  });
  assert.equal(verified.bidderName, "Real Account");
  assert.equal(verified.contact, "09178889999");
  assert.equal(verified.verifiedAccount, true);
  assert.equal(verified.contactSource, "account_profile");
  const noPhone = svc.resolveBidderIdentity(input, { _id: "u2", role: "customer", name: "No Phone", phone: "" });
  assert.equal(noPhone.contact, "09170000000");
  assert.equal(noPhone.contactSource, "entered");
  assert.throws(
    () => svc.resolveBidderIdentity(input, { _id: "a1", role: "admin", name: "Admin" }),
    /cannot bid on its own listings/
  );

  // Honeypot + timing.
  assert.throws(
    () => svc.validateBidInput({ name: "Bot", contact: "09171234567", amount: 1000, website: "http://spam" }),
    /not accepted/
  );
  const now = new Date("2027-01-01T12:00:00Z");
  assert.throws(
    () => svc.validateBidInput(
      { name: "Fast", contact: "09171234567", amount: 1000, formStartedAt: now.getTime() - 100 }, now
    ),
    /take a moment/
  );
  assert.equal(
    svc.validateBidInput(
      { name: "Human", contact: "09171234567", amount: 1000, formStartedAt: now.getTime() - 5000 }, now
    ).amount,
    1000
  );

  // Anti-snipe pure step.
  const end = new Date(now.getTime() + 60000);
  const sniped = svc.antiSnipeEndsAt(end, now);
  assert.equal(sniped.extended, true);
  assert.equal(sniped.endsAt.getTime() - end.getTime(), 120000);
  assert.equal(svc.antiSnipeEndsAt(new Date(now.getTime() + DAY), now).extended, false);

  // Public bid shows the verified flag, never contact/userId.
  const pub = svc.serializeBidPublic({
    _id: "b1", bidderName: "Real Account", contact: "09178889999", userId: "u1",
    verifiedAccount: true, amount: 1000, status: "valid", createdAt: now
  });
  assert.equal(pub.verifiedAccount, true);
  assert.equal(JSON.stringify(pub).includes("09178889999"), false);
  assert.equal(JSON.stringify(pub).includes("u1"), false);
});

test("pure: multi-key bid rate limits (contact, auction, IP rotation)", async () => {
  const { createBidRateLimiter, hitRateLimit } = await import("../src/middleware/rateLimit.js");

  const store = new Map();
  const opts = { windowMs: 600000, max: 2, now: 1000 };
  assert.equal(hitRateLimit(store, "k", opts).allowed, true);
  assert.equal(hitRateLimit(store, "k", { ...opts, dryRun: true }).allowed, true);
  assert.equal(hitRateLimit(store, "k", opts).allowed, true);
  assert.equal(hitRateLimit(store, "k", opts).allowed, false);

  const limiter = createBidRateLimiter();
  const req = (contact, auction = "a1", ip = "1.2.3.4") => ({
    ip, params: { id: auction }, body: { contact }
  });
  // Same contact + listing: 6 allowed, 7th blocked.
  for (let i = 0; i < 6; i += 1) assert.equal(limiter.check(req("09171234567"), 1000).allowed, true);
  const blocked = limiter.check(req("09171234567"), 1000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.rule, "contact_auction");
  // Blocked attempts do not burn the wider contact quota: 2 more on
  // another listing fit the 8-per-contact cap, the 3rd does not.
  assert.equal(limiter.check(req("09171234567", "a2"), 1000).allowed, true);
  assert.equal(limiter.check(req("09171234567", "a2"), 1000).allowed, true);
  assert.equal(limiter.check(req("09171234567", "a3"), 1000).rule, "contact");

  // Rotating numbers from one IP on one listing hits the IP+listing cap.
  const rotating = createBidRateLimiter();
  let last = null;
  for (let i = 0; i < 21; i += 1) {
    last = rotating.check(req(`091700000${String(i).padStart(2, "0")}`), 1000);
  }
  assert.equal(last.allowed, false);
  assert.equal(last.rule, "ip_auction");
});

test("pure: winner deadline + offer-next state transitions", async () => {
  const svc = await import("../src/services/auctionService.js");
  const now = new Date("2027-01-10T00:00:00Z");
  const auction = {
    _id: "a1", title: "Phone", status: "live", startingBid: 1000,
    startsAt: "2027-01-01T00:00:00Z", endsAt: "2027-01-09T00:00:00Z",
    winnerReplyHours: 12, winnerStatus: "", offeredBidId: "", winnerOfferHistory: []
  };
  const bids = [
    { _id: "b1", bidderName: "Ana", contact: "09170000001", amount: 1000, status: "valid", createdAt: "2027-01-02T00:00:00Z" },
    { _id: "b2", bidderName: "Ben", contact: "09170000002", amount: 1100, status: "valid", createdAt: "2027-01-03T00:00:00Z" },
    { _id: "b3", bidderName: "Cora", contact: "09170000003", amount: 1200, status: "valid", createdAt: "2027-01-04T00:00:00Z" },
    { _id: "b4", bidderName: "Cora", contact: "09170000003", amount: 1150, status: "valid", createdAt: "2027-01-03T12:00:00Z" }
  ];

  // Cannot offer next before contacting the winner; cannot contact early.
  assert.throws(() => svc.planWinnerTransition(auction, bids, "offer_next", now), /Start winner contact/);
  assert.throws(
    () => svc.planWinnerTransition({ ...auction, endsAt: "2027-01-20T00:00:00Z" }, bids, "contact_winner", now),
    /after bidding ends/
  );

  const contact = svc.planWinnerTransition(auction, bids, "contact_winner", now);
  assert.equal(contact.offeredBid._id, "b3");
  assert.equal(contact.patch.winnerStatus, "pending_contact");
  assert.equal(contact.patch.winnerDeadlineAt.getTime() - now.getTime(), 12 * 3600000);

  const pending = { ...auction, ...contact.patch };
  // Still inside the reply window: offer_next is refused.
  assert.throws(() => svc.planWinnerTransition(pending, bids, "offer_next", now), /still has time/);

  const confirmed = svc.planWinnerTransition(pending, bids, "confirm_winner", now);
  assert.equal(confirmed.patch.winnerStatus, "confirmed");
  const declined = svc.planWinnerTransition(
    { ...pending, ...confirmed.patch }, bids, "mark_winner_declined", now
  );
  assert.equal(declined.patch.winnerStatus, "declined");

  // Offer next skips Cora's other bid (same contact) and lands on Ben
  // with a fresh deadline.
  const later = new Date(now.getTime() + DAY);
  const offer = svc.planWinnerTransition(
    { ...pending, ...confirmed.patch, ...declined.patch }, bids, "offer_next", later
  );
  assert.equal(offer.offeredBid._id, "b2");
  assert.equal(offer.patch.winnerStatus, "pending_contact");
  assert.equal(offer.patch.winnerDeadlineAt.getTime() - later.getTime(), 12 * 3600000);

  // Deadline passes with no reply: offer_next works directly and records
  // the implicit no_reply, then Ana is last; after her, nobody is left.
  const afterDeadline = new Date(later.getTime() + 13 * 3600000);
  const offerAna = svc.planWinnerTransition(
    { ...auction, ...offer.patch }, bids, "offer_next", afterDeadline
  );
  assert.equal(offerAna.offeredBid._id, "b1");
  assert.ok(offerAna.patch.winnerOfferHistory.some((e) => e.bidId === "b2" && e.status === "no_reply"));
  const noReply = svc.planWinnerTransition(
    { ...auction, ...offerAna.patch }, bids, "mark_winner_no_reply", afterDeadline
  );
  assert.throws(
    () => svc.planWinnerTransition({ ...auction, ...offerAna.patch, ...noReply.patch }, bids, "offer_next", afterDeadline),
    /No next bidder/
  );
});

test("pure: booking confirmation validation, no assumed deposit", async () => {
  const { validateBookingConfirmation } = await import("../src/controllers/repairOpsController.js");
  const now = new Date("2027-01-10T00:00:00Z");

  assert.throws(() => validateBookingConfirmation({}, {}, now), /at least one/);
  assert.throws(
    () => validateBookingConfirmation({ bookingConfirmationStatus: "maybe" }, {}, now),
    /bookingConfirmationStatus must be/
  );
  assert.throws(
    () => validateBookingConfirmation({ depositStatus: "paid" }, {}, now),
    /depositStatus must be/
  );
  assert.throws(
    () => validateBookingConfirmation({ depositAmount: -5 }, {}, now),
    /positive amount/
  );
  assert.throws(
    () => validateBookingConfirmation({ confirmedAt: "not-a-date" }, {}, now),
    /valid date/
  );

  const confirmed = validateBookingConfirmation(
    { bookingConfirmationStatus: "confirmed", depositStatus: "requested" }, {}, now
  );
  assert.equal(confirmed.confirmedAt.getTime(), now.getTime());
  assert.equal("depositAmount" in confirmed, false, "no amount is invented");

  const received = validateBookingConfirmation(
    { depositStatus: "received", depositAmount: 500 }, { confirmedAt: now }, now
  );
  assert.equal(received.depositAmount, 500);

  const reset = validateBookingConfirmation(
    { bookingConfirmationStatus: "unconfirmed", depositStatus: "none" },
    { confirmedAt: now, depositAmount: 500 },
    now
  );
  assert.equal(reset.confirmedAt, null);
  assert.equal(reset.depositAmount, null);

  const noShow = validateBookingConfirmation(
    { bookingConfirmationStatus: "no_show" }, { confirmedAt: now }, now
  );
  assert.equal(noShow.bookingConfirmationStatus, "no_show");
  assert.equal("confirmedAt" in noShow, false, "confirmedAt history is kept");
});

async function freePort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

test("HTTP: requireAccount, verified/guest flags, winner flow, booking confirmation", async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: "pg-mem://phase2-anti-bogus-test",
      JWT_SECRET: "phase2-test-secret",
      CLIENT_URL: "http://localhost:5173",
      ADMIN_NAME: "Phase2 Admin",
      ADMIN_EMAIL: "phase2-admin@example.com",
      ADMIN_PASSWORD: "AdminPass123",
      SEED_SAMPLE_DATA: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let childLog = "";
  child.stdout.on("data", (c) => { childLog += c; });
  child.stderr.on("data", (c) => { childLog += c; });
  const request = async (method, route, { token, body } = {}) => {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: response.status, json, text };
  };
  try {
    let healthy = false;
    for (let i = 0; i < 60 && !healthy; i += 1) {
      try { healthy = (await request("GET", "/health")).json?.status === "ok"; } catch { /* boot */ }
      if (!healthy) await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(healthy, true, childLog);

    const admin = (await request("POST", "/auth/login", {
      body: { email: "phase2-admin@example.com", password: "AdminPass123" }
    })).json.token;
    const customerRes = await request("POST", "/auth/register", {
      body: { firstName: "Verified", lastName: "Bidder", contact: "09178889999", password: "Customer123", birthDate: "2000-01-15", gender: "prefer_not_to_say" }
    });
    const customer = customerRes.json.token;
    assert.ok(admin && customer, customerRes.text);

    // Min duration: 1-hour live rejected, draft ok, publishing it rejected.
    const shortLive = await request("POST", "/auctions/admin", {
      token: admin,
      body: { title: "Short live", category: "phone", startingBid: 1000, status: "live",
        endsAt: new Date(Date.now() + 3600000).toISOString() }
    });
    assert.equal(shortLive.status, 400, shortLive.text);
    assert.match(shortLive.json.message, /24 hours/);
    const draft = await request("POST", "/auctions/admin", {
      token: admin,
      body: { title: "Short draft", category: "phone", startingBid: 1000, status: "draft",
        endsAt: new Date(Date.now() + 3600000).toISOString() }
    });
    assert.equal(draft.status, 201, draft.text);
    const publish = await request("PATCH", `/auctions/admin/${draft.json.auction._id}`, {
      token: admin, body: { status: "live" }
    });
    assert.equal(publish.status, 400, publish.text);

    // requireAccount listing: guest blocked, verified account bids as
    // itself (typed spoof name/number ignored), admin cannot bid.
    const accountListing = await request("POST", "/auctions/admin", {
      token: admin,
      body: { title: "Account only phone", category: "phone", startingBid: 1000, status: "live",
        requireAccount: true, winnerReplyHours: 12,
        endsAt: new Date(Date.now() + 7 * DAY).toISOString() }
    });
    assert.equal(accountListing.status, 201, accountListing.text);
    assert.equal(accountListing.json.auction.requireAccount, true);
    const accountId = accountListing.json.auction._id;
    const guestBlocked = await request("POST", `/auctions/${accountId}/bids`, {
      body: { name: "Guest One", contact: "09170000001", amount: 1000 }
    });
    assert.equal(guestBlocked.status, 401, guestBlocked.text);
    const verifiedBid = await request("POST", `/auctions/${accountId}/bids`, {
      token: customer,
      body: { name: "Spoofed Name", contact: "09170000002", amount: 1000 }
    });
    assert.equal(verifiedBid.status, 201, verifiedBid.text);
    assert.equal(verifiedBid.json.bid.verifiedAccount, true);
    assert.equal(JSON.stringify(verifiedBid.json).includes("09178889999"), false);
    const adminBid = await request("POST", `/auctions/${accountId}/bids`, {
      token: admin, body: { name: "Admin", contact: "09170000003", amount: 1100 }
    });
    assert.equal(adminBid.status, 403, adminBid.text);
    const accountAdmin = await request("GET", `/auctions/admin/${accountId}`, { token: admin });
    assert.equal(accountAdmin.json.bids[0].bidderName, "Verified Bidder");
    assert.equal(accountAdmin.json.bids[0].contact, "09178889999");
    assert.equal(accountAdmin.json.bids[0].contactSource, "account_profile");
    assert.equal(accountAdmin.json.auction.winner.verifiedAccount, true);

    // Guest listing: unverified flag, self-outbid blocked, honeypot and
    // too-fast form rejected, ₱1,000/+₱100 still enforced.
    const guestListing = await request("POST", "/auctions/admin", {
      token: admin,
      body: { title: "Guest phone", category: "phone", startingBid: 1000, status: "live",
        endsAt: new Date(Date.now() + 7 * DAY).toISOString() }
    });
    const guestId = guestListing.json.auction._id;
    assert.equal(guestListing.json.auction.requireAccount, false);
    assert.equal(guestListing.json.auction.winnerReplyHours, 24);
    const bid = (name, contact, amount, extra = {}) =>
      request("POST", `/auctions/${guestId}/bids`, { body: { name, contact, amount, ...extra } });
    const first = await bid("Ana Guest", "09170000011", 1000);
    assert.equal(first.status, 201, first.text);
    assert.equal(first.json.bid.verifiedAccount, false);
    assert.equal((await bid("Ana Guest", "09170000011", 1100)).status, 409, "self-outbid blocked");
    assert.equal((await bid("Ben Guest", "09170000012", 1050)).status, 409, "+100 enforced");
    assert.equal((await bid("Ben Guest", "09170000012", 1100)).status, 201);
    assert.equal(
      (await bid("Bot Spam", "09170000013", 1200, { website: "http://spam.example" })).status,
      400,
      "honeypot rejected"
    );
    assert.equal(
      (await bid("Fast Bot", "09170000014", 1200, { formStartedAt: Date.now() })).status,
      429,
      "too-fast form rejected"
    );
    assert.equal((await bid("Cora Guest", "09170000015", 1200)).status, 201);

    // Rate limit: same contact on one listing caps at 6 attempts / 10 min.
    let spamStatus = 0;
    for (let i = 0; i < 7; i += 1) {
      spamStatus = (await request("POST", `/auctions/${accountId}/bids`, {
        body: { name: "Spammy", contact: "09170000016", amount: 100 }
      })).status;
    }
    assert.equal(spamStatus, 429);

    // Winner flow: end early starts the deadline, confirm, backed out,
    // offer next (Ben), no reply, offer next (Ana), confirm, sold at
    // Ana's amount.
    const action = (id, body) => request("POST", `/auctions/admin/${id}/action`, { token: admin, body });
    const ended = await action(guestId, { action: "end_early" });
    assert.equal(ended.json.auction.status, "ended", ended.text);
    assert.equal(ended.json.auction.winnerStatus, "pending_contact");
    assert.equal(ended.json.auction.winner.name, "Cora Guest");
    assert.ok(new Date(ended.json.auction.winnerDeadlineAt) - Date.now() > 23 * 3600000);
    const tooSoon = await action(guestId, { action: "offer_next" });
    assert.equal(tooSoon.status, 409, tooSoon.text);
    assert.equal((await action(guestId, { action: "confirm_winner" })).json.auction.winnerStatus, "confirmed");
    assert.equal((await action(guestId, { action: "mark_winner_declined" })).json.auction.winnerStatus, "declined");
    const offerBen = await action(guestId, { action: "offer_next" });
    assert.equal(offerBen.json.auction.winner.name, "Ben Guest", offerBen.text);
    assert.equal(offerBen.json.auction.winnerStatus, "pending_contact");
    assert.equal(offerBen.json.autoSend, false);
    assert.equal((await action(guestId, { action: "mark_winner_no_reply" })).json.auction.winnerStatus, "no_reply");
    const offerAna = await action(guestId, { action: "offer_next" });
    assert.equal(offerAna.json.auction.winner.name, "Ana Guest", offerAna.text);
    assert.equal(offerAna.json.auction.winnerOfferHistory.length, 3);
    await action(guestId, { action: "confirm_winner" });
    const sold = await action(guestId, { action: "mark_sold" });
    assert.equal(sold.json.auction.status, "sold", sold.text);
    assert.equal(sold.json.auction.winnerStatus, "sold");
    assert.equal(sold.json.auction.soldPrice, 1000, "sold at the offered bidder's amount");

    // Relist keeps the 24h floor and the account requirement.
    const shortRelist = await action(accountId, {
      action: "relist", endsAt: new Date(Date.now() + 2 * 3600000).toISOString()
    });
    assert.equal(shortRelist.status, 400, shortRelist.text);
    const relisted = await action(accountId, {
      action: "relist", endsAt: new Date(Date.now() + 3 * DAY).toISOString()
    });
    assert.equal(relisted.status, 201, relisted.text);
    assert.equal(relisted.json.auction.requireAccount, true);
    assert.equal(relisted.json.auction.winnerReplyHours, 12);

    // Ban by account: banned userId cannot bid even with another number.
    const secondRes = await request("POST", "/auth/register", {
      body: { firstName: "Bogus", lastName: "Account", contact: "09176667777", password: "Customer123", birthDate: "2000-01-15", gender: "prefer_not_to_say" }
    });
    const ban = await request("POST", "/auctions/admin/bans", {
      token: admin,
      body: { contact: "09170000099", userId: secondRes.json.user.id, reason: "Bogus bidding" }
    });
    assert.equal(ban.status, 201, ban.text);
    const bannedBid = await request("POST", `/auctions/${relisted.json.auction._id}/bids`, {
      token: secondRes.json.token,
      body: { name: "Bogus Account", contact: "09170000098", amount: 1000 }
    });
    assert.equal(bannedBid.status, 403, bannedBid.text);

    // Booking confirmation: guest repair booking still works, admin sets
    // confirmation/deposit state, guests/customers cannot.
    const guestRepair = await request("POST", "/repairs/public", {
      body: { name: "Booking Juan", deviceType: "phone", brand: "Infinix", model: "Smart 8",
        issueDescription: "Basag LCD", contactNumber: "09171234567" }
    });
    assert.equal(guestRepair.status, 201, guestRepair.text);
    const repairs = await request("GET", "/repairs?limit=100", { token: admin });
    const repair = repairs.json.repairRequests.find(
      (entry) => entry.requestNumber === guestRepair.json.requestNumber
    );
    assert.ok(repair, repairs.text);
    const bookingRoute = `/repairs/${repair._id}/booking-confirmation`;
    assert.equal(
      (await request("PATCH", bookingRoute, { body: { bookingConfirmationStatus: "confirmed" } })).status,
      401
    );
    assert.equal(
      (await request("PATCH", bookingRoute, { token: customer, body: { bookingConfirmationStatus: "confirmed" } })).status,
      403
    );
    const defaults = await request("PATCH", bookingRoute, {
      token: admin, body: { depositStatus: "none" }
    });
    assert.equal(defaults.status, 200, defaults.text);
    assert.deepEqual(defaults.json.booking, {
      bookingConfirmationStatus: "unconfirmed",
      depositStatus: "none",
      depositAmount: null,
      confirmedAt: null
    });
    const confirmedBooking = await request("PATCH", bookingRoute, {
      token: admin,
      body: { bookingConfirmationStatus: "confirmed", depositStatus: "requested" }
    });
    assert.equal(confirmedBooking.json.booking.bookingConfirmationStatus, "confirmed");
    assert.ok(confirmedBooking.json.booking.confirmedAt);
    assert.equal(confirmedBooking.json.booking.depositAmount, null, "no amount assumed");
    const noShow = await request("PATCH", bookingRoute, {
      token: admin,
      body: { bookingConfirmationStatus: "no_show", depositStatus: "received", depositAmount: 500, reason: "Customer did not arrive; deposit received at shop.", confirmIrreversible: true }
    });
    assert.equal(noShow.json.booking.bookingConfirmationStatus, "no_show");
    assert.equal(noShow.json.booking.depositAmount, 500);
    assert.equal(
      (await request("PATCH", bookingRoute, { token: admin, body: { bookingConfirmationStatus: "maybe" } })).status,
      400
    );
    assert.equal(
      (await request("PATCH", bookingRoute, { token: admin, body: { depositAmount: -1 } })).status,
      400
    );
  } finally {
    child.kill("SIGTERM");
  }
});
