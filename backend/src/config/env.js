import crypto from "crypto";
import dotenv from "dotenv";
import { validateDatabaseSchema } from "../db/schema.js";

dotenv.config();

// CLIENT_URL (comma-separated) always wins when set, so the currently
// deployed service keeps working with its existing Render env value until
// the service rename is done and CLIENT_URL is updated there. Only when it
// is unset do these brand defaults apply: the FixHub Isabela website first
// in production (it is also the base for password-reset links), local dev
// first otherwise. Both origins stay allowed either way.
const brandClientUrl = "https://fixhub-isabela.onrender.com";
const localClientUrl = "http://localhost:5173";
const defaultClientUrls =
  process.env.NODE_ENV === "production"
    ? [brandClientUrl, localClientUrl]
    : [localClientUrl, brandClientUrl];
const defaultClientUrl = defaultClientUrls[0];
const configuredClientUrls = process.env.CLIENT_URL
  ? process.env.CLIENT_URL.split(",")
      .map((value) => value.trim())
      .filter(Boolean)
  : [];
// Brand and local origins always stay allowed, even when an old CLIENT_URL
// value is still set on the host, so the live website and APK never break.
const clientUrls = [...new Set([...configuredClientUrls, ...defaultClientUrls])];

const nodeEnv = process.env.NODE_ENV || "development";
const isProduction = nodeEnv === "production";
// Render sets RENDER=true on deployed services. A deployed service that is
// not running as production would silently enable development behaviour
// (stack traces, weaker guards), so refuse to boot instead.
const isDeployedHost = process.env.RENDER === "true" || Boolean(process.env.RENDER_EXTERNAL_URL);

function failFast(message) {
  throw new Error(`[env] ${message}`);
}

if (!["development", "test", "production"].includes(nodeEnv)) {
  failFast(`NODE_ENV must be "development", "test", or "production" (got "${nodeEnv}").`);
}

if (isDeployedHost && !isProduction) {
  failFast("NODE_ENV must be set to \"production\" on a deployed host. Refusing to boot with development settings.");
}

const rawJwtSecret = process.env.JWT_SECRET || "";
const rawDatabaseUrl = process.env.DATABASE_URL || "";

// FixHub shares the existing the-quiet-blade Supabase project; its tables
// live in a dedicated schema, never in public. DATABASE_SCHEMA is
// optional (default "fixhub") and validated here so a bad or reserved
// value (public, system schemas, non-identifiers) fails the boot.
let databaseSchema;
try {
  databaseSchema = validateDatabaseSchema(process.env.DATABASE_SCHEMA);
} catch (error) {
  failFast(error.message);
}

if (isProduction) {
  if (!rawJwtSecret || rawJwtSecret === "development-secret" || rawJwtSecret.length < 16) {
    failFast("JWT_SECRET is missing or too weak in production. Set a long random JWT_SECRET env var.");
  }
  if (!rawDatabaseUrl) {
    failFast(
      "DATABASE_URL is missing in production. Set the Supabase Postgres DATABASE_URL env var (Transaction pooler connection string)."
    );
  }
  if (rawDatabaseUrl.startsWith("pg-mem://")) {
    failFast("DATABASE_URL uses the in-memory pg-mem double in production. Set the real Supabase DATABASE_URL env var.");
  }
  if (!/^postgres(ql)?:\/\//.test(rawDatabaseUrl)) {
    failFast("DATABASE_URL must be a Postgres connection string (postgres:// or postgresql://).");
  }
  if (/^postgres(ql)?:\/\/[^@/]*@?(127\.0\.0\.1|localhost)(:|\/|$)/.test(rawDatabaseUrl)) {
    failFast("DATABASE_URL points to localhost in production. Set the real Supabase DATABASE_URL env var.");
  }
}

// Outside production, a missing DATABASE_URL falls back to an in-memory
// Postgres double so local dev boots without installing Postgres. That
// data is gone on restart, so say so loudly; production above refuses it.
let databaseUrl = rawDatabaseUrl;
if (!databaseUrl) {
  databaseUrl = "pg-mem://fixhub-dev";
  console.warn(
    "[env] DATABASE_URL is not set; using an in-memory database for local development. Data will NOT survive a restart. Set DATABASE_URL in backend/.env (Supabase or local Postgres) to keep data."
  );
}

// Never fall back to a known secret. In local development without
// JWT_SECRET, use a random per-boot secret so tokens cannot be forged
// from anything published in this repo (they just stop working on restart).
let jwtSecret = rawJwtSecret;
if (!jwtSecret) {
  jwtSecret = crypto.randomBytes(32).toString("hex");
  console.warn(
    "[env] JWT_SECRET is not set; using a random per-boot secret for local development. Set JWT_SECRET in backend/.env to keep sessions across restarts."
  );
}

export const env = {
  nodeEnv,
  isProduction,
  monitorErrors: process.env.MONITOR_ERRORS
    ? process.env.MONITOR_ERRORS !== "false"
    : isProduction,
  port: process.env.PORT || 5000,
  databaseUrl,
  databaseSchema,
  jwtSecret,
  clientUrl: clientUrls[0] || defaultClientUrl,
  clientUrls,
  // Number of trusted reverse-proxy hops in front of Express (Render = 1).
  // Only trust X-Forwarded-For through that hop so clients cannot spoof it.
  trustProxy: process.env.TRUST_PROXY !== undefined
    ? Number(process.env.TRUST_PROXY) || 0
    : isProduction
      ? 1
      : 0,
  // Sample/demo products are only ever seeded when explicitly opted in
  // outside production.
  seedSampleData: process.env.SEED_SAMPLE_DATA === "true" && !isProduction,
  adminName: process.env.ADMIN_NAME || "",
  adminEmail: process.env.ADMIN_EMAIL || "",
  adminPassword: process.env.ADMIN_PASSWORD || "",
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || "",
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || "",
  cloudinaryUrl: process.env.CLOUDINARY_URL || "",
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || "",
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  facebookAppId: process.env.FACEBOOK_APP_ID || "",
  facebookAppSecret: process.env.FACEBOOK_APP_SECRET || "",
  resendApiKey: process.env.RESEND_API_KEY || "",
  // Overridable only so tests can point at a local mock; production
  // leaves this unset and uses Resend's real endpoint.
  resendApiUrl: process.env.RESEND_API_URL || "https://api.resend.com/emails",
  alertFromEmail: process.env.ALERT_FROM_EMAIL || "",
  alertReplyToEmail: process.env.ALERT_REPLY_TO_EMAIL || "",
  firebaseProjectId: process.env.FIREBASE_PROJECT_ID || "",
  firebaseServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "",
  firebaseServiceAccountBase64: process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 || "",
  cjApiKey: process.env.CJ_API_KEY || "",
  cjPhpExchangeRate: Number(process.env.CJ_PHP_EXCHANGE_RATE || 58),
  cjMarkupPercent: Number(process.env.CJ_MARKUP_PERCENT || 15),
  aliExpressAppKey: process.env.ALIEXPRESS_APP_KEY || "",
  spocketApiKey: process.env.SPOCKET_API_KEY || ""
};
