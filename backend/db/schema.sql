-- FixHub database schema: Supabase Postgres (replaces MongoDB/Mongoose).
--
-- Schema isolation (important): FixHub shares the EXISTING the-quiet-blade
-- Supabase project with another app. Do NOT create a new Supabase project
-- for FixHub. Every FixHub table, index, and sequence lives in the
-- dedicated "fixhub" schema below, and every name in this file is
-- schema-qualified (fixhub.<table>). Nothing in this file creates, alters,
-- or drops anything in "public" or any other schema of the host project,
-- so the other app's tables are untouched even where names collide
-- (for example a users table in the public schema belonging to the host app).
-- Indexes are created ON fixhub tables, so Postgres stores each index in
-- the fixhub schema too.
--
-- How to run:
--   Option A (automatic): the backend runs this file on every boot
--     (backend/src/db/migrate.js). It is idempotent, so re-running is safe.
--   Option B (manual): paste this whole file into the Supabase SQL editor
--     of the existing the-quiet-blade project and run it once.
--   DATABASE_SCHEMA (optional, default "fixhub") renames the schema for
--     the automatic path only; migrate.js substitutes the validated name
--     into this file. The manual paste always uses "fixhub".
--
-- Design: one JSONB document table per former Mongo collection. Each row is
--   id          text primary key (24-char hex id, same shape the API/frontend
--               already use, so no API or frontend change was needed)
--   data        jsonb, the full document (including _id/createdAt/updatedAt)
--   created_at / updated_at  timestamptz mirrors for sorting and inspection
--   seq         insertion order (identity sequence, also in fixhub)
-- Hot lookup fields get expression indexes; unique fields get unique
-- expression indexes. The backend (DATABASE_URL, postgres role) is the only
-- client: row level security is enabled with NO policies, schema usage and
-- table/sequence access are revoked from anon / authenticated / public,
-- and the fixhub schema is NOT added to the project's exposed schemas, so
-- the public Supabase API (PostgREST) cannot see, read, or write these
-- tables. Do not add anon policies and do not expose this schema.
-- Auth stays the app's own JWT auth; Supabase Auth is not used.

create schema if not exists fixhub;

create table if not exists fixhub.users (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.products (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.orders (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.repair_requests (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.conversations (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.notifications (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.media_assets (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.reviews (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.store_settings (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.activity_logs (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.contact_messages (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.newsletter_subscribers (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);

-- Phase 3 repair operations (additive; existing repair data untouched).
create table if not exists fixhub.parts_inventory (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.walk_in_queue (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.repair_estimate_rates (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);

-- Bidding (Dec 30, 2026, MJ go): long-term auctions for phones, laptops,
-- computers, PC parts, and repaired units. Contact numbers live only in
-- bids/bidder_bans and are never serialized publicly; reserve price lives
-- only in auctions.data and is stripped from public responses.
create table if not exists fixhub.auctions (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.bids (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
create table if not exists fixhub.bidder_bans (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);
-- Real watchers (Jan 1, 2027): one row per watcher per listing, identity
-- only as a SHA-256 hash. Public/admin responses carry the count only.
create table if not exists fixhub.auction_watchers (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint generated always as identity
);

-- Full-document search/containment support per table.
create index if not exists users_data_gin on fixhub.users using gin (data);
create index if not exists products_data_gin on fixhub.products using gin (data);
create index if not exists orders_data_gin on fixhub.orders using gin (data);
create index if not exists repair_requests_data_gin on fixhub.repair_requests using gin (data);
create index if not exists conversations_data_gin on fixhub.conversations using gin (data);
create index if not exists notifications_data_gin on fixhub.notifications using gin (data);
create index if not exists reviews_data_gin on fixhub.reviews using gin (data);
create index if not exists store_settings_data_gin on fixhub.store_settings using gin (data);
create index if not exists activity_logs_data_gin on fixhub.activity_logs using gin (data);
create index if not exists contact_messages_data_gin on fixhub.contact_messages using gin (data);
create index if not exists newsletter_subscribers_data_gin on fixhub.newsletter_subscribers using gin (data);
create index if not exists parts_inventory_data_gin on fixhub.parts_inventory using gin (data);
create index if not exists walk_in_queue_data_gin on fixhub.walk_in_queue using gin (data);
create index if not exists repair_estimate_rates_data_gin on fixhub.repair_estimate_rates using gin (data);
create index if not exists auctions_data_gin on fixhub.auctions using gin (data);
create index if not exists bids_data_gin on fixhub.bids using gin (data);
create index if not exists bidder_bans_data_gin on fixhub.bidder_bans using gin (data);
create index if not exists auction_watchers_data_gin on fixhub.auction_watchers using gin (data);

-- Unique fields (sparse: empty/missing values never collide, matching the
-- old sparse unique indexes). Email uniqueness is case-insensitive.
create unique index if not exists users_email_unique
  on fixhub.users ((lower(data->>'email')))
  where data->>'email' is not null and data->>'email' <> '';
create unique index if not exists products_slug_unique
  on fixhub.products ((data->>'slug'))
  where data->>'slug' is not null and data->>'slug' <> '';
create unique index if not exists orders_order_number_unique
  on fixhub.orders ((data->>'orderNumber'))
  where data->>'orderNumber' is not null and data->>'orderNumber' <> '';
create unique index if not exists repair_requests_request_number_unique
  on fixhub.repair_requests ((data->>'requestNumber'))
  where data->>'requestNumber' is not null and data->>'requestNumber' <> '';
create unique index if not exists repair_requests_submission_dedupe_unique
  on fixhub.repair_requests ((data->>'submissionDedupeKey'))
  where data->>'submissionDedupeKey' is not null and data->>'submissionDedupeKey' <> '';
create index if not exists repair_requests_content_dedupe_idx
  on fixhub.repair_requests ((data->>'contentDedupeKey'));
create index if not exists repair_requests_contact_normalized_idx
  on fixhub.repair_requests ((data->>'contactNormalized'));
create unique index if not exists newsletter_subscribers_email_unique
  on fixhub.newsletter_subscribers ((lower(data->>'email')))
  where data->>'email' is not null and data->>'email' <> '';

-- Hot lookup / filter / sort fields.
create index if not exists users_role_idx on fixhub.users ((data->>'role'));
create index if not exists users_phone_idx on fixhub.users ((data->>'phone'));
create index if not exists users_created_at_idx on fixhub.users (created_at desc);
create index if not exists products_status_idx on fixhub.products ((data->>'status'));
create index if not exists products_category_idx on fixhub.products ((data->>'category'));
create index if not exists products_owner_idx on fixhub.products ((data->>'owner'));
create index if not exists products_created_at_idx on fixhub.products (created_at desc);
create index if not exists orders_user_idx on fixhub.orders ((data->>'user'));
create index if not exists orders_status_idx on fixhub.orders ((data->>'status'));
create index if not exists orders_created_at_idx on fixhub.orders (created_at desc);
create index if not exists repair_requests_customer_idx on fixhub.repair_requests ((data->>'customer'));
create index if not exists repair_requests_seller_idx on fixhub.repair_requests ((data->>'seller'));
create index if not exists repair_requests_status_idx on fixhub.repair_requests ((data->>'status'));
create index if not exists repair_requests_created_at_idx on fixhub.repair_requests (created_at desc);
create index if not exists conversations_customer_idx on fixhub.conversations ((data->>'customer'));
create index if not exists conversations_seller_idx on fixhub.conversations ((data->>'seller'));
create index if not exists conversations_product_idx on fixhub.conversations ((data->>'product'));
create index if not exists conversations_order_idx on fixhub.conversations ((data->>'order'));
create index if not exists conversations_repair_request_idx on fixhub.conversations ((data->>'repairRequest'));
create index if not exists conversations_context_status_idx on fixhub.conversations ((data->>'contextType'), (data->>'status'));
create index if not exists conversations_last_message_at_idx on fixhub.conversations ((data->>'lastMessageAt') desc);
create index if not exists notifications_recipient_user_idx on fixhub.notifications ((data->>'recipientUser'));
create index if not exists notifications_recipient_role_idx on fixhub.notifications ((data->>'recipientRole'));
create index if not exists notifications_recipient_repair_idx on fixhub.notifications ((data->>'recipientRepair'));
create index if not exists notifications_recipient_conversation_idx on fixhub.notifications ((data->>'recipientConversation'));
create index if not exists conversations_contact_reference_idx on fixhub.conversations ((data->>'contactReference'));
create index if not exists conversations_guest_access_token_hash_idx on fixhub.conversations ((data->>'guestAccessTokenHash'));
create index if not exists contact_messages_reference_idx on fixhub.contact_messages ((data->>'reference'));
create index if not exists notifications_created_at_idx on fixhub.notifications (created_at desc);
create index if not exists reviews_product_idx on fixhub.reviews ((data->>'product'));
create index if not exists reviews_user_idx on fixhub.reviews ((data->>'user'));
create index if not exists reviews_created_at_idx on fixhub.reviews (created_at desc);
create index if not exists activity_logs_category_idx on fixhub.activity_logs ((data->>'category'));
create index if not exists activity_logs_action_idx on fixhub.activity_logs ((data->>'action'));
create index if not exists activity_logs_actor_user_idx on fixhub.activity_logs ((data->>'actorUser'));
create index if not exists activity_logs_created_at_idx on fixhub.activity_logs (created_at desc);
create index if not exists contact_messages_status_idx on fixhub.contact_messages ((data->>'status'));
create index if not exists parts_inventory_name_idx on fixhub.parts_inventory ((data->>'name'));
create index if not exists walk_in_queue_date_idx on fixhub.walk_in_queue ((data->>'dateKey'), (data->>'status'));
create index if not exists repair_estimate_rates_service_idx on fixhub.repair_estimate_rates ((data->>'serviceKey'));
create index if not exists repair_requests_contact_idx on fixhub.repair_requests ((data->>'contactNumber'));
create index if not exists contact_messages_created_at_idx on fixhub.contact_messages (created_at desc);
create index if not exists auctions_status_idx on fixhub.auctions ((data->>'status'));
create index if not exists auctions_category_idx on fixhub.auctions ((data->>'category'));
create index if not exists auctions_ends_at_idx on fixhub.auctions ((data->>'endsAt'));
create index if not exists bids_auction_idx on fixhub.bids ((data->>'auctionId'));
create index if not exists bids_contact_idx on fixhub.bids ((data->>'contact'));
create index if not exists auction_watchers_auction_idx on fixhub.auction_watchers ((data->>'auctionId'));
create unique index if not exists auction_watchers_unique
  on fixhub.auction_watchers ((data->>'auctionId'), (data->>'watcherKey'));
create unique index if not exists bidder_bans_contact_unique
  on fixhub.bidder_bans ((data->>'contact'))
  where data->>'contact' is not null and data->>'contact' <> '';

-- BEGIN SUPABASE RLS (backend-only access; stripped only for the pg-mem
-- in-memory test/dev double, which cannot parse RLS statements)
alter table fixhub.users enable row level security;
alter table fixhub.products enable row level security;
alter table fixhub.orders enable row level security;
alter table fixhub.repair_requests enable row level security;
alter table fixhub.conversations enable row level security;
alter table fixhub.notifications enable row level security;
alter table fixhub.reviews enable row level security;
alter table fixhub.store_settings enable row level security;
alter table fixhub.activity_logs enable row level security;
alter table fixhub.contact_messages enable row level security;
alter table fixhub.newsletter_subscribers enable row level security;
alter table fixhub.parts_inventory enable row level security;
alter table fixhub.walk_in_queue enable row level security;
alter table fixhub.repair_estimate_rates enable row level security;
alter table fixhub.auctions enable row level security;
alter table fixhub.bids enable row level security;
alter table fixhub.bidder_bans enable row level security;
alter table fixhub.auction_watchers enable row level security;
alter table fixhub.media_assets enable row level security;
revoke all on table fixhub.users, fixhub.products, fixhub.orders, fixhub.repair_requests, fixhub.conversations,
  fixhub.notifications, fixhub.reviews, fixhub.store_settings, fixhub.activity_logs, fixhub.contact_messages,
  fixhub.newsletter_subscribers, fixhub.parts_inventory, fixhub.walk_in_queue, fixhub.repair_estimate_rates,
  fixhub.auctions, fixhub.bids, fixhub.bidder_bans, fixhub.auction_watchers, fixhub.media_assets from anon;
revoke all on table fixhub.users, fixhub.products, fixhub.orders, fixhub.repair_requests, fixhub.conversations,
  fixhub.notifications, fixhub.reviews, fixhub.store_settings, fixhub.activity_logs, fixhub.contact_messages,
  fixhub.newsletter_subscribers, fixhub.parts_inventory, fixhub.walk_in_queue, fixhub.repair_estimate_rates,
  fixhub.auctions, fixhub.bids, fixhub.bidder_bans, fixhub.auction_watchers, fixhub.media_assets from authenticated;
revoke all on table fixhub.users, fixhub.products, fixhub.orders, fixhub.repair_requests, fixhub.conversations,
  fixhub.notifications, fixhub.reviews, fixhub.store_settings, fixhub.activity_logs, fixhub.contact_messages,
  fixhub.newsletter_subscribers, fixhub.parts_inventory, fixhub.walk_in_queue, fixhub.repair_estimate_rates,
  fixhub.auctions, fixhub.bids, fixhub.bidder_bans, fixhub.auction_watchers, fixhub.media_assets from public;
revoke all on schema fixhub from anon;
revoke all on schema fixhub from authenticated;
revoke all on schema fixhub from public;
revoke all on all sequences in schema fixhub from anon;
revoke all on all sequences in schema fixhub from authenticated;
revoke all on all sequences in schema fixhub from public;
-- Future objects created in this schema by this role start locked down too.
alter default privileges in schema fixhub revoke all on tables from anon;
alter default privileges in schema fixhub revoke all on tables from authenticated;
alter default privileges in schema fixhub revoke all on tables from public;
alter default privileges in schema fixhub revoke all on sequences from anon;
alter default privileges in schema fixhub revoke all on sequences from authenticated;
alter default privileges in schema fixhub revoke all on sequences from public;
-- END SUPABASE RLS
