# FixHub Bidding

Implemented Dec 30, 2026 (MJ go). Local only until MJ approves push/deploy.

## Rules (enforced server-side)
- Long-term bidding, not a short live auction. MJ sets the start/end date per listing.
- No buy now. Highest valid bid at end time wins.
- Starting minimum bid PHP 1,000. Every next bid at least +PHP 100.
- Anti-snipe: a bid in the last 2 minutes extends the end by 2 minutes.
- Reserve price optional and hidden: the amount is admin-only; public pages only show reserve met / not met.
- No account to bid: name + Philippine mobile number, optional Messenger name. Contact numbers are never shown publicly; bid history shows masked names.
- Winner replies within the per-listing deadline (default 24h, MJ sets 1-168h), then meetup in Aurora, Isabela, test before payment. No online payment.
- Bogus bidders can be voided and banned by contact number.

## Pages
- Public: `/bidding` (categories phone/laptop/computer/PC parts/repaired units, ending soon, device-saved watchlist, sold archive, search), `/bidding/:id` (photos, specs, repair history, test results, honest defects, trust badges, countdown on server time, bid form, masked history, share link), `/bidding-rules`.
- Home shows an ending-soon section when listings are in their final day.
- Admin: `/admin/bidding` (dashboard stats, create/edit with photo upload or URLs, winner/next bidder contact, end early, cancel, relist, mark sold, void bid, ban/unban, copy-only winner/next-bidder/share templates).

## Backend
- Tables in the `fixhub` schema: `auctions`, `bids`, `bidder_bans` (JSONB document tables like the rest; RLS on, no anon access).
- API under `/api/auctions`; admin routes behind `protect + authorize("admin")`.
- Bid placement is atomic: transaction + `SELECT ... FOR UPDATE` on the auction row, ban check, amount validation, insert bid, update totals/anti-snipe in one commit. Rate limit 10 attempts per IP+contact per 10 minutes.
- Countdowns use `serverNow` from the API; the client offsets its clock.

## Deliberately not built (future)
Auto-bid, bid alerts (Messenger/SMS/push), deposit, GCash payment, delivery/shipping, repair-slot bidding.

## Tests
`backend/test/bidding.test.js` covers rules, atomic parallel bids, privacy leaks, anti-snipe, void/ban, sold archive, relist/cancel, stats, rate limit, admin guards.
