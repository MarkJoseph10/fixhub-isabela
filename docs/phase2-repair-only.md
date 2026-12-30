# Phase 2 - Solo repair shop scope cut

Date: Dec 30, 2026. Decision ni MJ: **"Repair only, walang parts shop."**
Local code lang ito; hindi pa naka-push o naka-deploy. Live pa rin ang
dating version sa fixhub-isabela.onrender.com hanggang i-deploy ni MJ.

## Ano ang sentro ngayon

- Public repair page sa `/` kahit walang account: services (computer
  parts replacement/service for any computer part, OS installation and
  software, custom PC build part by part, any type of phone/laptop parts
  replacement, LCD, battery, buttons/small parts, laptop keyboard,
  check-up; MJ capabilities update Dec 30, 2026, superseding the earlier
  replacement-parts-only scope), Aurora, Isabela, paano magpa-repair,
  booking/request form.
- Guest booking: `POST /api/repairs/public` (pangalan, contact number,
  device, issue). Balik ay request number lang.
- Public tracking: `/track-repair` + `POST /api/repairs/track`
  (request number + contact number na ginamit sa booking, rate-limited,
  walang personal data o claim code sa sagot, parehong 404 pag mali).
- Account flow buo pa rin: `/repairs` booking, quote approve/reject,
  repair chat, notifications, claim code.
- Admin una ang repairs: `/admin` at `/admin/repairs` ay repair list na
  may customer name/contact, status workflow, quote, slots, finalize.
  Admin nav: Repairs, Messages, Customers, Activity Log, Settings,
  Repair page.
- Presyo: price range pagkatapos ma-check, final price confirmed bago
  magsimula ang repair. Walang invented exact prices.
- Warranty: "Warranty details are confirmed before repair." Walang
  invented warranty days.
- Walang fake testimonials, ratings, sold counts, sandbox/demo labels,
  generic social links, o `.example` support email sa public pages.
  Facebook button lalabas lang pag may totoong Page URL sa admin settings.

## Dinisable / tinanggal sa flow

Frontend routes (lumang URL ay redirect sa repair page, hindi blank):

- Shop: `/product/:slug`, `/cart`, `/checkout`, `/checkout/success/*`,
  `/orders`, `/wishlist`, `/installments`, `/track-order` (papuntang
  `/track-repair`), `/shipping-policy`, `/return-policy`.
- Seller: `/become-seller`, `/seller/*` (dashboard, products, orders,
  repairs, technician apply, appeal, messages).
- Admin shop: `/admin/products`, `/admin/orders`, `/admin/installments`,
  `/admin/dropshipping`, `/admin/technicians`, `/admin/reports`
  (redirect lahat sa `/admin/repairs`).
- Nav/footer/mobile nav/native header: repair, track, my repairs,
  messages, contact, download lang. Cart/wishlist providers tinanggal
  sa app shell. Chat ay repair threads lang; product/order chat filters
  at quick replies tinanggal.
- Admin Customers page: simpleng customer list na lang (walang seller
  applications/payouts/appeals/discipline). Admin Settings: shop name,
  public copy, Facebook URL, GCash details, SEO lang (walang shipping,
  promos, installments, sales dashboard/reset).
- Repair workspace: walang seller select/filter/assign/service points,
  walang product catalog fetch; admin na ang gumagawa ng workflow stages.
- Sample products hindi na sine-seed kahit `SEED_SAMPLE_DATA=true`.

Backend API (410 Gone, kahit admin):

- `/api/products`, `/api/orders`, `/api/payments`, `/api/suppliers`
  (dropshipping import/sync/connect), `/api/reviews`, `/api/analytics`,
  `/api/newsletter`, `/api/stats`, `/api/settings/checkout`,
  `/api/users/seller/*` (apply, technician apply, dashboard, payout,
  appeal, applications), `/api/users/wishlist`.
- Repair seller surface: `GET /api/repairs/seller/mine`,
  `/api/repairs/service-points/*`, `PATCH /api/repairs/:id/assign`.
- Product/order conversation creation: 410; repair chat lang.
- Uploads: admin only (dati admin+seller).
- Repair workflow actions (quote, slots, schedule, finalize, status
  stages): admin only. Seller accounts walang repair queue access;
  lumang seller assignment sa record ay history na lang.
- Quote naka-lock pag approved na ng customer (409). Slots hindi pwede
  sa nakaraan. Customer upload ay `reported_issue` category lang.
- Store settings defaults at exact-match migration: gadget/shop copy
  naging repair copy, generic social URLs naging blank, installments
  naging off. Custom admin values hindi ginagalaw.

## Hindi binura (sinadya)

- Backend controllers/models/routes files ng marketplace, seller,
  dropshipping, installments: nasa repo pa rin pero hindi naka-mount o
  410 ang sagot. Walang DB schema break; existing repair/order/product
  data buo. Bagong field lang ay `customerName` sa repair request
  (additive, para sa guest bookings) at `customer` ay pwede nang null.
- Frontend page components ng shop/seller: nasa disk pa rin pero hindi
  naka-route at hindi kasama sa build. Pwedeng burahin sa cleanup phase
  pag sigurado nang hindi na babalik ang shop.
- Lumang notification/chat records na product/order ang context:
  mababasa pa rin ang history, pero hindi na makakagawa ng bago.

## Tests

- `backend/test/phase2-repair-only.test.js`: disabled routes 410,
  public options/booking validation/tracking validation, repair
  services/scope/pricing/warranty copy, public status serialization
  walang claim code/contact leak, settings migration, frontend route/nav
  scope checks.
- Existing suite in-update kung saan shop flow ang inaasahan
  (order/product creation ay 410 na ngayon).

## Kulang / decisions ni MJ

1. Facebook Page URL ng FixHub Isabela (ilagay sa Admin Settings; saka
   lang lalabas ang Facebook button sa public page/footer).
2. Contact number / Messenger link na pwedeng i-public, at support email
   kung meron. Tinanggal ang dating placeholder email at hindi
   kinumpirmang WhatsApp number.
3. Exact shop address at oras (ngayon "Aurora, Isabela" lang, walang
   invented hours/address).
4. Price ranges per service/model kung gusto nang ipakita ang numero
   (ngayon range-after-check ang nakalagay, walang invented presyo).
5. Warranty days/policy kung gusto nang i-public (ngayon confirmed
   before repair ang nakalagay).
6. GCash name/number para sa repair payment (Admin Settings; hindi ito
   lumalabas sa public settings payload).
7. Deploy go: local lang ito, walang push/deploy na ginawa.
