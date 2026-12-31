# FixHub launch phase inventory (Dec 31, 2026)

Local only. No push/deploy/install in this pass. MJ: "ayusin mo na lahat
phase by phase para maayos." Facebook Page facebook.com/FixHubIsabela is
set up; shop is ready to accept clients; bidding has no live listing yet.

## Approved feature inventory (keep working, check after every batch)
- Repair booking: guest + account, grouped services Phone 8 / Laptop 8 /
  Computer 5 / Software 6 = 27, exact model + issue, photos, quote approve.
- Tracking without account (request number + contact), queue, estimate.
- Admin repairs: status flow, quote, schedule/slots, claim code (customer
  sees it, shop verifies, one-time, expires), rating after completion.
- Repair ops: parts inventory link/unlink, costing/kita, warranty record,
  before/after photo consent, Messenger templates (copy only), CSV backup,
  repeat-customer search by phone, walk-in queue, estimate rates.
- Bidding: long-term, MJ sets duration/end, no buy-now, start minimum
  PHP 1,000, next bid at least +PHP 100, anti-snipe +2 min, hidden reserve,
  bidder contact hidden publicly, watchlist, share links, sold archive,
  admin void/ban/relist/mark-sold.
- English-only UI, 6 themes incl. dark, live background, minimized phone
  sections, same design website + app, admin drawer on phone/native.
- Settings: shop contact/hours/address/Messenger/GCash/warranty/prices are
  admin-configurable; public pages show only what MJ actually set.

## Excluded list (must stay out / disabled)
- Marketplace shop, seller accounts/payouts, dropshipping, installments,
  product reviews, fake testimonials/ratings/sold counts (APIs 410, old
  URLs redirect; orphaned files stay on disk until MJ decides delete).
- Buy-now, online payment gateway, paid SMS/OTP, auto-send Messenger/FB.
- Invented prices, warranty days, address beyond Aurora, Isabela, hours,
  GCash number, support email, first bidding unit. Blank until MJ sets.
- Board-level repair / water-damage promises. Replacement parts + software
  + PC builds only, per MJ scope.

## Version parity plan (Phase 7)
- One version number everywhere per release: Android versionName/
  versionCode (frontend/android/app/build.gradle), website download page
  fallback, admin mobileApp settings (androidLatestVersion), APK file in
  backend/public/downloads/fixhub-release.apk.
- Current installed on MJ phone: v1.1.4 (versionCode 6), admin login OK.
  Local gradle matches 1.1.4/6; download-page fallback matches 1.1.4.
- Next release: bump gradle + fallback + admin setting together, rebuild
  APK, replace download file, verify /download shows the new version and
  the app update check agrees, then MJ installs. Never bump only one.
- Auth origins: website origin + native capacitor origins
  (https://localhost, capacitor://localhost) are allowlisted in app.js;
  localhost dev origins only outside production.

## MJ decisions (updated Dec 31, 2026: "lahat tanong oo", no bidding upload yet)
- APPROVED: winner reply deadline 24h; minimum bidding duration 24h;
  public shop details/prices may be shown once MJ sets the exact values.
  Fields are ready and blank; nothing is invented in code.
- Still needed from MJ (exact values only): warranty days/policy text,
  shop hours, exact address line, contact number, support email, GCash
  name/number + show publicly or not, public service prices/ranges.
- First real bidding unit: not yet (MJ: fix everything else first).
- Legacy marketplace: APIs answer 410, old URLs redirect, orphaned
  pages/components are not routed or bundled. Files stay on disk until
  MJ picks delete vs archive; repo private or not still open.
- Push/deploy + APK rebuild: done Dec 31, 2026 (organized admin, APK v1.1.6).
- Backup restore: dry-run validation + create-missing-only import
  (existing records skipped, never overwritten/deleted), admin only.
- Fast-open: see docs/fast-open-measurement-dec31.md.
