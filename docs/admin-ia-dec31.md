# FixHub Admin information architecture (Dec 31, 2026)

Deployed Dec 31, 2026 with APK v1.1.6 (versionCode 8). MJ tested the app and
said admin is magulo: long scroll, everything stacked, fields that do not
belong on a page. Rule for this pass: every main button opens its own clean
page; a field lives only on the page for its job; optional fields are
collapsed under "More options"; required fields only are visible first.

## Audit before (what was wrong)

- `/admin` was the repairs list+detail mega-page (RepairWorkspacePage,
  3,244 lines): stat cards + queue list + ~15 stacked sections (summary,
  signals, tips, workflow, override, quote, schedule/slots, uploads,
  finalize, claim, rating, dispute, confirmation/deposit, Phase3 panel
  with 6 more forms, chat, media, history) on one scroll. First repair
  auto-opened, so the list was never just a list.
- Phase3RepairPanel stacked public tracking, Messenger templates,
  inventory parts, costing, warranty, and photo consent in one panel.
- Bidding: stats + 21-field create/edit form + every listing with ~10
  action buttons + inline bids/templates + bans, all on one page.
- Settings: theme + 19 fields (shop, warranty, public copy, GCash, SEO)
  in one form. Queue/Inventory/Estimate: add/edit form always on top of
  the list. Costing also carried the warranty list. Growth stacked
  captions + links + checklist + stats. Customers stacked phone-history
  search over the customer list. Messages stacked inbox over thread on
  phone. Sidebar was one flat list of 13 links; bottom nav had no Home.

## Approved feature inventory (keep working)

From docs/launch-phase-inventory.md, unchanged: repair booking/tracking/
queue/estimate; admin status flow, quote, schedule/slots, claim code,
rating; parts inventory link/unlink, costing/kita, warranty, before/after
consent, Messenger templates (copy only), CSV/JSON backup + restore,
repeat-customer search, walk-in queue, estimate rates; bidding long-term
(no buy-now, start >= PHP 1,000, +PHP 100, anti-snipe, hidden reserve,
contact hidden publicly, watchlist, void/ban/relist/mark-sold, winner
flow); English UI, themes/dark, fast-open; settings blank until MJ sets
exact values (never invented).

## Excluded (must stay out)

Marketplace/seller/dropshipping/installments/reviews/fake proof (410 +
redirects), buy-now, payment gateway, paid SMS/OTP, auto-send Messenger,
invented prices/warranty/address/hours/GCash, board-level/water-damage
promises. Orphaned legacy pages stay unrouted on disk.

## New page map

- `/admin` Admin home: short counts + quick actions only, no forms.
- `/admin/repairs` list only (search + status + quick filter chips).
  - `/admin/repairs/:id/overview` status (tappable stages), schedule,
    claim/release, alerts, advanced status override (collapsed).
  - `/admin/repairs/:id/customer` customer + unit, confirmation, dispute
    (only when open/resolved), reported photos.
  - `/admin/repairs/:id/diagnosis` diagnosis uploads, technician notes,
    final summary, parts used + inventory link, next state.
  - `/admin/repairs/:id/payment` quote, payment status/method/reference,
    deposit, job costing/profit.
  - `/admin/repairs/:id/warranty` warranty record, after/proof uploads,
    before/after photo link + consent, media gallery.
  - `/admin/repairs/:id/messages` repair chat, public tracking ETA/note,
    Messenger templates.
  - `/admin/repairs/:id/history` timeline, audit trail, rating.
  - Old `/admin/repairs?repair=<id>` links redirect to overview.
- `/admin/queue` list; `/admin/queue/new` issue number form only.
- `/admin/bidding` list; `/new`, `/:id` detail + bids + winner actions +
  templates, `/:id/edit`, `/bans`.
- `/admin/inventory` list; `/new`, `/:id/edit`.
- `/admin/estimate` rates list; `/new`, `/:id/edit`.
- `/admin/costing` summary; `/repairs` per-job list; `/warranty` list.
- `/admin/customers` list; `/history` repeat-customer phone search.
- `/admin/messages` inbox; phone shows inbox OR thread, never both.
- `/admin/growth` captions; `/links`; `/checklist` checklist + stats.
- `/admin/backup` export; `/restore`.
- `/admin/activity-log` filters + list (already one job).
- `/admin/settings` menu; `/shop`, `/payment`, `/warranty`, `/app`
  (theme + public page copy + SEO).

## Fields removed / moved / collapsed

- Removed from view (not features): solo-workflow tips card, duplicate
  stat cards on repairs (chips already filter), duplicate device/contact/
  invoice boxes on overview, empty dispute card when no dispute,
  technician note inside quote form (lives in Diagnosis), payment +
  warranty fields inside finalize form (live in Payment / Warranty;
  backend preserves absent fields, verified in repairController).
- Moved: deposit -> Payment; confirmation -> Customer/Unit; rating ->
  History; warranty list out of Costing; bans out of bidding list;
  winner actions out of bidding list cards into listing detail.
- Collapsed optional: slot offer/block + slot list, status override,
  bidding unit details + advanced (reserve/start/reply/account/status,
  photo URLs - upload is primary), inventory variant/models/threshold/
  supplier/active, estimate device/issue/note/active, queue note.
- Labels carry units (PHP, days, hours, pcs); status/stage/confirmation
  are tappable choices; defaults kept (start bid 1000, reply 24h,
  ends +7 days, queue/inventory defaults unchanged).

## Test results (Dec 31, local mock API + headless Chromium)

- 41 admin routes x phone (390x844) + desktop (1440x900): expected
  content present, no blank page, no horizontal overflow, forbidden/
  duplicate fields absent on checked routes. ALL CHECKS PASSED.
- Click-through: Admin home -> Repairs -> job -> all 7 repair tabs;
  Bidding list -> detail -> edit. Phone submit buttons hit-tested
  against bottom nav (queue/inventory/bidding/settings forms): ok.
- Phone Messages: inbox only, tap opens thread only, back to inbox.
- API down: session-check screen with Retry, no blank admin.
- Phone scroll after split: most pages 1.0-1.9x viewport; longest are
  Payment/Costing 3.2x, Overview 2.6x, Diagnosis 2.5x (each one job).
- Frontend vite build ok. Backend tests 82/82 (2 wiring assertions
  updated to the new routes/labels).
- Found + fixed: DashboardPage/AdminHomePage/AdminPageNav missing from
  tailwind content scan (their unique classes were not generated).
- Screenshots: docs/screenshots-admin-ia-dec31/ (8 pages x phone/desktop).
