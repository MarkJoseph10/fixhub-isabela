// Audit Dec 31, 2026 fixes: bidding edit locks after first bid,
// generic 500 responses. Pure units only, no DB, no secrets.
import assert from "node:assert/strict";
import test from "node:test";

process.env.NODE_ENV = "test";

test("auction edit locks reserve/end-shortening/draft after first bid", async () => {
  const svc = await import("../src/services/auctionService.js");
  const existing = {
    title: "Phone", category: "phone", startingBid: 1000,
    reservePrice: 5000, status: "live",
    startsAt: "2026-12-30T00:00:00Z", endsAt: "2027-01-06T00:00:00Z",
    winnerReplyHours: 24
  };
  const opts = { existing, hasBids: true };
  assert.throws(
    () => svc.validateAuctionInput({ reservePrice: 6000 }, opts),
    /Reserve price cannot change/
  );
  assert.throws(
    () => svc.validateAuctionInput({ endsAt: "2027-01-03T00:00:00Z" }, opts),
    /cannot be shortened/
  );
  assert.throws(
    () => svc.validateAuctionInput({ status: "draft" }, opts),
    /cannot go back to draft/
  );
  // Extending the end after bids is allowed.
  const extended = svc.validateAuctionInput(
    { endsAt: "2027-01-10T00:00:00Z" }, opts
  );
  assert.equal(extended.endsAt.toISOString(), "2027-01-10T00:00:00.000Z");
  // Without bids, reserve/end/draft edits still work.
  const free = svc.validateAuctionInput(
    { reservePrice: 6000, status: "draft" },
    { existing, hasBids: false }
  );
  assert.equal(free.reservePrice, 6000);
  assert.equal(free.status, "draft");
});

test("error handler hides raw 500 internals, keeps 4xx messages", async () => {
  const { errorHandler } = await import("../src/middleware/errorHandler.js");
  const run = (error) => {
    let status; let body;
    const res = {
      status(code) { status = code; return this; },
      json(payload) { body = payload; return this; }
    };
    errorHandler(error, { path: "/x", method: "GET", headers: {} }, res, () => {});
    return { status, body };
  };
  const boom = run(new Error("duplicate key value violates unique constraint users_email"));
  assert.equal(boom.status, 500);
  assert.equal(boom.body.message.includes("constraint"), false);
  const bad = new Error("Starting bid must be at least ₱1,000");
  bad.statusCode = 400;
  const res400 = run(bad);
  assert.equal(res400.status, 400);
  assert.match(res400.body.message, /Starting bid/);
});
