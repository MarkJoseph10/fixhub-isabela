# Phase 3 - Repair features

Local code only (Dec 30, 2026, MJ: "tuloy mo hanggang matapos na wag ka
titigil"). Not pushed/deployed by this change. Supabase `fixhub` schema,
JSONB documents; all new fields/tables are additive so existing repair
data is untouched. New tables are created by the idempotent
`backend/db/schema.sql` on boot (RLS on, no anon/authenticated access,
same as every other FixHub table).

## Features

1. **Tracking without account** - guest track (request number + contact
   number) now shows a status timeline (Natanggap -> Tapos na),
   admin-controlled public note and ETA (`PATCH /repairs/:id/public-info`,
   admin). No name/contact/claim code/costing in the public payload.
2. **English Messenger templates** - per repair in the admin workspace:
   received, checking, quote ready, waiting parts, ready for pickup,
   warranty reminder (`GET /repairs/:id/message-templates`, admin).
   Copy button + `m.me` link only when admin saved a Messenger
   username/link for the customer. Nothing auto-sends.
3. **Estimate calculator** - public `/estimate` + `POST /repairs/estimate`.
   Range comes only from admin rates (`/admin/estimate`,
   `repair_estimate_rates` table; service + device type + issue keyword,
   most specific match wins). No rate = no price shown. Final-price-after-
   check disclaimer always shown. Service keys (backend `REPAIR_SERVICES`, mirrored by frontend
   `src/utils/repairServices.js` fallback) are grouped by `category`:
   Phone Services (`lcd`, `battery`, `phone_charging_port`, `buttons`,
   `phone_speaker_earpiece`, `phone_camera`, `phone_back_cover`,
   `phone_parts`), Laptop Services (`laptop_lcd`, `laptop_battery`,
   `keyboard`, `laptop_storage`, `laptop_ram`, `laptop_charging`,
   `laptop_fan_cleaning`, `laptop_parts`), Computer Services
   (`computer_parts`, `pc_build`, `pc_upgrade`, `pc_cleaning`, `checkup`),
   and Software Services (`software`, `drivers_software`, `virus_removal`,
   `data_backup_transfer`, `password_account_help`,
   `software_troubleshooting`). Keys from the first list are kept (only
   relabeled device-specific) so saved estimate rates keep working.
   Device types include `phone`, `laptop`, and `computer`.
4. **Parts inventory** - `/admin/inventory` (`parts_inventory` table):
   name, compatible models, stock, cost, supplier note, low-stock flag.
   Linking a part to a repair deducts stock and snapshots cost; removing
   it (or dropping it in finalize) restores stock. Oversell is blocked.
5. **Job costing / kita** - per repair (labor charge, other cost, total
   paid, paid date) + `/admin/costing` summary today/month/all
   (Asia/Manila). Profit = total paid - parts cost - other cost.
   Admin-only serialization; customers never see costing.
6. **Warranty tracking** - admin-entered start/end (or admin-entered
   days from start; no invented default), claim status
   (none/claimed/approved/rejected/resolved), claim note admin-only.
   Public tracking shows under-warranty or not.
7. **Before/after photos + consent** - admin photo link or existing
   upload sections; consent checkbox + note. Public tracking shows
   before/after photos only when consent is on.
8. **Walk-in queue** - `/admin/queue` issues daily numbers,
   waiting/serving/done/cancelled. Public `/queue` display shows
   numbers/status/service only, never names or contact numbers.
9. **Repeat customer by phone** - Admin Customers page search by contact
   number (`GET /repairs/admin/customers/search`, admin) with full
   repair history and total paid.
10. **CSV backup** - `/admin/backup` downloads repairs/customers/
    inventory CSV (`GET /repairs/admin/export/:kind`, admin), with
    spreadsheet formula-injection escaping.

## Access rules

- Admin-only: estimate rates, inventory, queue management, costing,
  customer search, CSV export, templates, public-info, part link/unlink,
  warranty, photo link/consent.
- Public: estimate, queue display, guest tracking, booking, options.
- No fake data, no invented prices or warranty days, no secrets in code.

## Tests

- `backend/test/phase3-repair-features.test.js`: pure helpers, full HTTP
  flow for all 10 features (pg-mem), admin-only guards (401/403),
  public-leak checks, frontend route/nav/page wiring.
- Full suite: 45/45. Frontend build passes.
