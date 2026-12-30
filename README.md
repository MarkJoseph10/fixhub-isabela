# FixHub Isabela

Website brand: **FixHub Isabela** (https://fixhub-isabela.onrender.com).
Android app name: **FixHub** (package `com.fixhub.app`, APK file
`fixhub-release.apk`). Backend API:
https://fixhub-isabela-api.onrender.com.

**Repair only** (MJ decision, Dec 30, 2026): solo phone, laptop, and
computer service shop in Aurora, Isabela. Services are grouped as Phone
Services, Laptop Services, Computer Services, and Software Services
(phone/laptop part replacement and upgrades, any desktop computer part,
custom PC builds part by part, Windows/OS and software services). There is
no parts shop, marketplace, seller program, dropshipping, or installment
plan. See `docs/phase2-repair-only.md` for what was disabled and what
decisions are still open (Facebook Page URL, shop hours, exact address,
price ranges, warranty days, support email). Design, themes
(light/dark + color themes), logo, live background, and login/API
reliability: see `docs/design-system.md`.

It includes:

- Public repair page (no account): services, scope, booking request form,
  and repair tracking by request number + contact number
- Customer accounts: repair bookings, quote approval, repair chat,
  notifications
- Admin (MJ): repair queue with status workflow, quotes, slots, finalize,
  claim code, customers, messages, settings
- React + Tailwind frontend and Express + Supabase Postgres backend

Old marketplace code and data remain in the repo/database but are not
routed or reachable; see the Phase 2 doc before re-enabling anything.

## Folder structure

```text
fixhub-isabela/
|-- backend/
|   |-- uploads/
|   |-- .env.example
|   |-- package.json
|   `-- src/
|       |-- app.js
|       |-- server.js
|       |-- config/
|       |   |-- db.js
|       |   |-- env.js
|       |   `-- multer.js
|       |-- controllers/
|       |   |-- authController.js
|       |   |-- orderController.js
|       |   |-- analyticsController.js
|       |   |-- newsletterController.js
|       |   |-- productController.js
|       |   |-- reviewController.js
|       |   |-- statsController.js
|       |   |-- storeSettingsController.js
|       |   |-- supplierController.js
|       |   |-- uploadController.js
|       |   `-- userController.js
|       |-- data/
|       |   |-- sampleProducts.js
|       |   `-- seed.js
|       |-- middleware/
|       |   |-- auth.js
|       |   `-- errorHandler.js
|       |-- models/
|       |   |-- NewsletterSubscriber.js
|       |   |-- Order.js
|       |   |-- Product.js
|       |   |-- Review.js
|       |   |-- StoreSettings.js
|       |   `-- User.js
|       |-- routes/
|       |   |-- analyticsRoutes.js
|       |   |-- authRoutes.js
|       |   |-- newsletterRoutes.js
|       |   |-- orderRoutes.js
|       |   |-- paymentRoutes.js
|       |   |-- productRoutes.js
|       |   |-- reviewRoutes.js
|       |   |-- statsRoutes.js
|       |   |-- storeSettingsRoutes.js
|       |   |-- supplierRoutes.js
|       |   |-- uploadRoutes.js
|       |   `-- userRoutes.js
|       |-- services/
|       |   |-- paymentService.js
|       |   |-- seedService.js
|       |   |-- storeSettingsService.js
|       |   `-- dropshipping/
|       |       |-- aliExpressService.js
|       |       |-- baseProvider.js
|       |       |-- cjDropshippingService.js
|       |       |-- providerFactory.js
|       |       `-- spocketService.js
|       `-- utils/
|           |-- ApiError.js
|           |-- asyncHandler.js
|           |-- commerce.js
|           |-- createSlug.js
|           |-- createToken.js
|           `-- validators.js
|-- frontend/
|   |-- .env.example
|   |-- index.html
|   |-- package.json
|   |-- postcss.config.js
|   |-- tailwind.config.js
|   |-- vite.config.js
|   `-- src/
|       |-- App.jsx
|       |-- index.css
|       |-- main.jsx
|       |-- api/
|       |   `-- client.js
|       |-- components/
|       |   |-- admin/
|       |   |   `-- StatsCard.jsx
|       |   |-- common/
|       |   |   |-- LoadingScreen.jsx
|       |   |   `-- OrderStatusBadge.jsx
|       |   |-- layout/
|       |   |   |-- AdminSidebar.jsx
|       |   |   |-- Footer.jsx
|       |   |   `-- Navbar.jsx
|       |   `-- store/
|       |       |-- ProductCard.jsx
|       |       `-- SearchFilters.jsx
|       |-- context/
|       |   |-- AuthContext.jsx
|       |   |-- CartContext.jsx
|       |   |-- StoreSettingsContext.jsx
|       |   `-- WishlistContext.jsx
|       |-- layouts/
|       |   |-- AdminLayout.jsx
|       |   `-- StoreLayout.jsx
|       |-- pages/
|       |   |-- admin/
|       |   |   |-- AdminOrdersPage.jsx
|       |   |   |-- CustomersPage.jsx
|       |   |   |-- DashboardPage.jsx
|       |   |   |-- DropshippingPage.jsx
|       |   |   `-- ProductsPage.jsx
|       |   `-- store/
|       |       |-- AuthPage.jsx
|       |       |-- CartPage.jsx
|       |       |-- CheckoutPage.jsx
|       |       |-- HomePage.jsx
|       |       |-- OrdersPage.jsx
|       |       |-- ProductDetailsPage.jsx
|       |       |-- TrackOrderPage.jsx
|       |       `-- WishlistPage.jsx
|       `-- routes/
|           `-- ProtectedRoute.jsx
|-- .gitignore
|-- package.json
`-- README.md
```

## Tech stack

- Frontend: React, React Router, Tailwind CSS, Framer Motion, Axios
- Backend: Node.js, Express, JWT auth, Multer, Stripe
- Database: Supabase Postgres in the existing the-quiet-blade project,
  isolated in the dedicated `fixhub` schema (JSONB document tables,
  `backend/db/schema.sql`); no new Supabase project

## Features included

### Authentication

- Register and login with email and password
- Admin and customer roles
- JWT token storage in local storage
- Protected customer and admin routes

### Admin dashboard

- Sales, profit estimate, conversion rate, and revenue trend cards
- Low-stock alerts, best-selling products, and most-viewed product insights
- Branding controls for store name, logo, banner, and hero image
- Shipping settings for fixed or location-based fees
- Payment toggles for Stripe, PayPal, GCash, Maya, bank transfer, and COD
- Promotion controls for bundles, free gifts, limited offers, and promo codes
- Product create, edit, and delete flow with variants, cost price, and bundle eligibility
- Product image upload via Multer
- Order and payment status management
- Customer list
- Dropshipping sandbox actions for connect, import, and sync

### Customer storefront

- Homepage with gadget-focused hero section, promotions, newsletter capture, and product grid
- Search, sort, and category filters
- Product detail page with social proof, reviews, variants, and wishlist
- Cart with quantity controls
- Checkout page with guest checkout, shipping preview, promo codes, and multi-payment options
- Wishlist page
- Order history page with tracking statuses
- Public guest order tracking page

### Payments

- Stripe-ready payment intent endpoint
- COD, GCash, Maya, bank transfer, and PayPal sandbox-ready tracked checkout options
- Mock sandbox fallback when no Stripe secret key is configured

### Dropshipping

- Provider adapter structure for:
  - AliExpress
  - CJ Dropshipping
  - Spocket
- Import placeholder products into your local catalog
- Sync workflow scaffold for stock and pricing updates

## Setup instructions

### 1. Install prerequisites

Install these first on your machine:

- Node.js LTS: https://nodejs.org/
- Optional: access to the existing the-quiet-blade Supabase project
  (https://supabase.com) or local Postgres. Do not create a new Supabase
  project for FixHub. Without `DATABASE_URL`, local development uses an
  in-memory database that resets on restart.

After installing, restart your terminal and confirm:

```bash
node -v
npm -v
```

### 2. Open the project

Project location:

`D:\VS Code Files\fixhub-isabela`

### 3. Install dependencies

From the project root:

```bash
npm install
```

### 4. Create environment files

Create these files:

- `backend/.env`
- `frontend/.env`

Copy from:

- `backend/.env.example`
- `frontend/.env.example`

Example backend values:

```env
PORT=5000
DATABASE_URL=postgresql://postgres.<project-ref>:<database-password>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres
DATABASE_SCHEMA=fixhub
JWT_SECRET=replace-this-with-a-long-secret
CLIENT_URL=http://localhost:5173
STRIPE_SECRET_KEY=
RESEND_API_KEY=
ALERT_FROM_EMAIL=
ALERT_REPLY_TO_EMAIL=
CJ_API_KEY=
ALIEXPRESS_APP_KEY=
SPOCKET_API_KEY=
```

Example frontend values:

```env
VITE_API_URL=http://localhost:5000/api
```

### 5. Database

No local database install is required for development: without
`DATABASE_URL` the backend uses an in-memory Postgres double and warns
that data resets on restart. To keep local data, set `DATABASE_URL` in
`backend/.env` to a local Postgres URL or the Transaction pooler
connection string of the existing the-quiet-blade Supabase project
(**Connect** > **Transaction pooler**). Tables are created automatically
on boot from `backend/db/schema.sql` (idempotent), inside the dedicated
`fixhub` schema only (`DATABASE_SCHEMA`, optional, defaults to `fixhub`;
never set it to `public`). Nothing is created or changed in the host
project's `public` or any other schema.

### 6. Run the app

From the root folder:

```bash
npm run dev
```

This should start:

- Backend on `http://localhost:5000`
- Frontend on `http://localhost:5173`

### 7. Admin account

There is no seeded/demo admin account. The admin user is created on
first backend start (only while the `fixhub.users` table is empty) from the
`ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` env vars in
`backend/.env`. Set those before the first run, then log in with them.

Sample products are not seeded automatically. For local development
only, set `SEED_SAMPLE_DATA=true` to seed them on an empty `fixhub.products`
table; they never seed in production. The destructive
`npm run seed` script deletes all products/users/settings and refuses
to run in production or without `SEED_CONFIRM=DELETE_ALL_LOCAL_DATA`.

## Deployment guide

This repo now uses a native-first deployment flow:

- Website download portal: Render static site
- Backend API: Render web service
- Database: existing the-quiet-blade Supabase project, dedicated
  `fixhub` schema (no new Supabase project)
- Client app: Android build from the Capacitor project in `frontend/android`

### Renaming the live Render services (one-time)

The code and `render.yaml` already use the brand names
(`fixhub-isabela` website, `fixhub-isabela-api` backend), and every URL in
code is env-driven with the brand URL only as fallback, so the currently
deployed services keep working on their existing env values until this
rename is done. Do **not** apply/sync the Blueprint before renaming:
a Blueprint whose service names differ from the existing services can
create new services instead of renaming the existing ones.

1. In the Render dashboard, open the existing backend service and check
   its current `CLIENT_URL`. Add the new website origin to it (keep the
   current origin too, comma-separated) so CORS accepts both during the
   transition, e.g.
   `CLIENT_URL=<current-website-url>,https://fixhub-isabela.onrender.com`.
   The first entry is the base for password-reset links.
2. Rename the existing backend service to `fixhub-isabela-api`
   (service **Settings** > **Name**). Confirm the resulting URL is
   https://fixhub-isabela-api.onrender.com (if Render shows a suffixed
   URL because the name was taken, use that actual URL everywhere below
   instead) and that `https://fixhub-isabela-api.onrender.com/api/health`
   returns ok.
3. On the existing website service, set
   `VITE_API_URL=https://fixhub-isabela-api.onrender.com/api` and
   redeploy it (Vite env values are baked in at build time, so an env
   change without a rebuild does nothing).
4. Rename the existing website service to `fixhub-isabela` and confirm
   https://fixhub-isabela.onrender.com loads and its API calls succeed.
   The old `onrender.com` URLs stop working after a rename; there is no
   automatic redirect.
5. Set the backend `CLIENT_URL` to its final value, new origin first:
   `CLIENT_URL=https://fixhub-isabela.onrender.com,http://localhost:5173`
   (drop the old origin once the new site is verified).
6. Update live data that code defaults do not overwrite: in the admin
   Settings page set store name `FixHub Isabela`, logo/banner/hero alt
   text, SEO title/description, social links, and
   `mobileApp.androidUpdateUrl` if it still points at the old backend or
   old APK filename (the fallback download is now
   `https://fixhub-isabela-api.onrender.com/downloads/fixhub-release.apk`).
   Also update `ALERT_FROM_EMAIL` / `ALERT_REPLY_TO_EMAIL` in Render if
   they still carry the old brand/support address.
7. Update external links: the website link on the FixHub Isabela
   Facebook Page, and any Google/Facebook OAuth allowed origins or
   redirect URIs, to https://fixhub-isabela.onrender.com.
8. Android (Phase 4 APK): rebuild with package `com.fixhub.app` and app
   name `FixHub`, with `VITE_NATIVE_API_URL` unset (brand API fallback)
   or set to the new API URL, publish the build as `fixhub-release.apk`,
   and replace `backend/public/downloads/fixhub-release.apk`. The new
   package id installs as a new app; installs of the old package will
   not auto-update to it.
9. Verify end to end: health check, website load, login, public store
   settings show `FixHub Isabela`, APK download link, and a password
   reset email link pointing at the new website URL.

### 1. Push the project to GitHub

Render imports directly from GitHub, so make sure the latest version of this project is pushed to the repository you want to deploy.

### 2. Use the existing the-quiet-blade Supabase project

Do **not** create a new Supabase project for FixHub. FixHub shares the
existing **the-quiet-blade** Supabase project and keeps every table,
index, and sequence in its own dedicated `fixhub` schema, so the other
app's tables in `public` (and every other schema of that project) are
never created, altered, or dropped by FixHub, even where table names
collide.

1. Open the existing **the-quiet-blade** project in Supabase.
2. Click **Connect** and copy the **Transaction pooler** connection
   string (port `6543`). Replace the password placeholder with that
   project's database password. Use the Transaction pooler string, not
   the direct/session connection: the backend is built for it (unnamed
   statements, schema-qualified table names, no `search_path`).
3. Use that whole string as the backend `DATABASE_URL` env var in
   Render. Never commit it or paste it in chat.

No manual table setup is needed: on first boot the backend runs
`backend/db/schema.sql` (idempotent), which creates the `fixhub` schema
(`CREATE SCHEMA IF NOT EXISTS fixhub`) and all FixHub tables and indexes
inside it, enables row level security with no policies, and revokes
schema/table/sequence access from `anon`, `authenticated`, and `public`.
You may also paste that file into the SQL editor of the the-quiet-blade
project yourself; both paths converge.

Keep the `fixhub` schema **out** of the project's exposed schemas
(Supabase **Settings** > **API** > **Exposed schemas**): do not add
`fixhub` there. Together with RLS and the revokes, that keeps FixHub
tables invisible to the public Supabase API (PostgREST); only the
backend, through `DATABASE_URL`, can reach them. The app keeps its own
JWT auth; Supabase Auth is not used.

`DATABASE_SCHEMA` is optional and defaults to `fixhub`. Leave it unset
or set it to `fixhub`; never set it to `public` (the backend refuses
`public` and other reserved schemas at boot).

### 3. Create the Render Blueprint

In Render:

1. Click `New +`
2. Choose `Blueprint`
3. Select your GitHub repository
4. Render will detect the root `render.yaml`

That Blueprint creates:

- `fixhub-isabela-api` for the Express backend
- `fixhub-isabela` for the Android download portal website

### 4. Set backend environment variables in Render

Add these values to `fixhub-isabela-api` (the Blueprint in `render.yaml`
already sets `NODE_ENV=production` and `DATABASE_SCHEMA=fixhub`; confirm
they are present). If an old `MONGO_URI` env var still exists on the
service, **delete it** -- FixHub no longer uses MongoDB.

```env
NODE_ENV=production
DATABASE_SCHEMA=fixhub
DATABASE_URL=postgresql://postgres.<project-ref>:<database-password>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres
JWT_SECRET=replace-this-with-a-long-secret
CLIENT_URL=http://localhost:5173,https://fixhub-isabela.onrender.com
ADMIN_NAME=FixHub Isabela Admin
ADMIN_EMAIL=your-admin-email@example.com
ADMIN_PASSWORD=replace-this-with-a-strong-password
STRIPE_SECRET_KEY=
RESEND_API_KEY=re_xxxxxxxxx
ALERT_FROM_EMAIL=FixHub Isabela <alerts@your-domain.com>
ALERT_REPLY_TO_EMAIL=support@fixhub-isabela.example
CJ_API_KEY=
ALIEXPRESS_APP_KEY=
SPOCKET_API_KEY=
```

### Chat email alert setup

Chat email alerts use [Resend](https://resend.com/). The code is already wired up, but production sending only works after these backend values are configured:

- `RESEND_API_KEY`
- `ALERT_FROM_EMAIL`
- `ALERT_REPLY_TO_EMAIL` optional

Important:

- `ALERT_FROM_EMAIL` must use a sender address from a verified domain in Resend.
- `ALERT_REPLY_TO_EMAIL` can be your support inbox, including Gmail.
- If these values are missing, chat still works, but email alerts are skipped safely.

Example:

```env
RESEND_API_KEY=re_xxxxxxxxx
ALERT_FROM_EMAIL=FixHub Isabela <alerts@your-domain.com>
ALERT_REPLY_TO_EMAIL=support@fixhub-isabela.example
```

For local browser development plus the live website portal, keep `CLIENT_URL` pointed at both the local frontend and the deployed download site. Native Android requests are already allowed by the backend CORS rules for Capacitor origins.

### Website download portal

The browser site is now a native app download portal, not the storefront itself. It reads the public Android package URL from admin settings:

- `mobileApp.androidUpdateUrl`

If that field is left blank, the website and native update prompt both fall back to:

```text
https://fixhub-isabela-api.onrender.com/downloads/fixhub-release.apk
```

That makes it possible to host the signed APK from the backend while keeping the shopping experience inside the installed Android app.

### Android push notifications (Firebase / FCM)

Android push notifications are wired in the app and backend, but real remote push delivery only works after Firebase is configured.

#### Backend env values

Add these to `fixhub-isabela-api`:

```env
FIREBASE_PROJECT_ID=your-firebase-project-id
FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
```

If your host makes raw JSON hard to paste, use Base64 instead:

```env
FIREBASE_PROJECT_ID=your-firebase-project-id
FIREBASE_SERVICE_ACCOUNT_BASE64=eyJ0eXBlIjoic2VydmljZV9hY2NvdW50IiwiLi4uIn0=
```

Use either `FIREBASE_SERVICE_ACCOUNT_JSON` or `FIREBASE_SERVICE_ACCOUNT_BASE64`.

#### Android app file

Download `google-services.json` from Firebase and place it here:

```text
frontend/android/app/google-services.json
```

This file is ignored by Git on purpose and should not be committed.

#### Firebase setup flow

1. Create a Firebase project for the Android app.
2. Add an Android app with package name:

```text
com.fixhub.app
```

3. Download `google-services.json` and copy it into `frontend/android/app/google-services.json`.
4. In Firebase Console, open Cloud Messaging and make sure the project is enabled for FCM.
5. In Google Cloud / Firebase service accounts, generate a service account JSON with permission to send Firebase Cloud Messaging requests.
6. Add the service account JSON to the backend using one of the env vars above.

#### After Firebase files are added

Rebuild and sync Android:

```bash
cd frontend
npm run build
npx cap sync android
```

### 5. Set frontend environment variables in Render

Add this value to `fixhub-isabela`:

```env
VITE_API_URL=https://fixhub-isabela-api.onrender.com/api
```

### 6. Build and sync the Android app

After the backend is live and your native API target is correct, rebuild the frontend bundle and sync it into Android:

```bash
cd frontend
npm run build
npx cap sync android
```

### 7. Test the live native app and website download portal

Check these before distribution:

- Website home/download page
- Backend health check: `https://fixhub-isabela-api.onrender.com/api/health`
- APK direct download: `https://fixhub-isabela-api.onrender.com/downloads/fixhub-release.apk`
- Login using the custom `ADMIN_EMAIL` and `ADMIN_PASSWORD` you set in Render
- Product creation and checkout flow
- Push notification registration and delivery on Android
- APK or AAB install on a real device

### Production note about uploads

The current upload system stores files on the backend server's local disk (`backend/uploads`). This is fine for local development, but on many cloud hosts those files can be lost after redeploys or instance restarts. For long-term production use, move uploads to a storage service such as Cloudinary or Amazon S3.

## Suggested next upgrades

- Replace the current tracked manual flows for GCash, Maya, PayPal, and bank transfer with real gateway integrations
- Add real Stripe Checkout or Payment Element on the frontend
- Replace local file uploads with Cloudinary or S3
- Add refresh tokens or HTTP-only cookie auth
- Add supplier credential persistence in Postgres
- Add email notifications and shipment webhooks

## Notes

- Frontend build verification was completed successfully with Vite production build.
- The current payment setup fully tracks multiple methods in orders, while Stripe remains the only automated sandbox payment initialization in code.
- Newsletter capture is included, but outbound campaigns or email automation are not yet wired up.
