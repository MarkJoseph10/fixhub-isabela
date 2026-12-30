import pg from "pg";
import { getDatabaseSchema, validateDatabaseSchema } from "./schema.js";

// Single Postgres pool for the whole backend. Production points at Supabase
// Postgres through DATABASE_URL (use the Transaction pooler connection
// string, port 6543: Render's free tier opens few connections and the
// pooler is built for that; node-postgres uses unnamed statements, which
// are safe in transaction pooling mode).
//
// Schema isolation: FixHub shares the existing the-quiet-blade Supabase
// project and keeps its tables in the dedicated "fixhub" schema (see
// backend/db/schema.sql). This pool deliberately sets NO search_path --
// not via connection options, not via a SET on connect. The Transaction
// pooler does not preserve per-connection session state between
// transactions, so search_path could silently revert to the host
// project's default ("public") on a later checkout. Instead every query
// in model.js/migrate.js uses schema-qualified names ("fixhub"."users")
// built by backend/src/db/schema.js, which is correct on any pooled
// connection. DATABASE_SCHEMA (optional, default "fixhub") is validated
// here at pool init so a bad value fails the boot, not a later query.
//
// Development/test only: a DATABASE_URL of pg-mem://<name> swaps in an
// in-memory Postgres double (pg-mem). Data vanishes on restart, which is
// exactly why env.js refuses that scheme in production. With no
// DATABASE_URL at all outside production, env.js defaults to pg-mem and
// warns loudly, so local dev works without installing Postgres.

let pool = null;
let poolKind = null; // "postgres" | "pg-mem"
let poolSchema = null; // validated DATABASE_SCHEMA for this pool

function needsSsl(connectionString) {
  try {
    const url = new URL(connectionString);
    if (url.searchParams.get("sslmode") === "disable") {
      return false;
    }
    const host = url.hostname.toLowerCase();
    return host !== "localhost" && host !== "127.0.0.1" && host !== "::1";
  } catch {
    return false;
  }
}

export async function initPool(databaseUrl, databaseSchema = getDatabaseSchema()) {
  // Validate before anything connects: "public", system schemas, and
  // anything that is not a plain identifier are refused (schema.js).
  const schema = validateDatabaseSchema(databaseSchema);
  if (pool) {
    if (poolSchema !== schema) {
      throw new Error(
        `Database pool already initialized for schema "${poolSchema}"; ` +
          `refusing to switch to "${schema}" in the same process.`
      );
    }
    return pool;
  }
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set. Set the Supabase Postgres DATABASE_URL env var.");
  }
  poolSchema = schema;

  if (databaseUrl.startsWith("pg-mem://")) {
    // Lazy import: pg-mem is a devDependency and must never load (or be
    // required) in production.
    const { newDb } = await import("pg-mem");
    const db = newDb();
    const { Pool } = db.adapters.createPg();
    pool = new Pool();
    poolKind = "pg-mem";
    return pool;
  }

  pool = new pg.Pool({
    connectionString: databaseUrl,
    // Small pool: one free-tier Render instance against the Supabase
    // transaction pooler does not need (or get) many connections.
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    // Supabase requires TLS. The pooler certificate chain is not in Node's
    // default bundle on every host, so verify is relaxed while encryption
    // stays on; the connection string itself is the credential.
    ssl: needsSsl(databaseUrl) ? { rejectUnauthorized: false } : undefined
  });
  poolKind = "postgres";
  pool.on("error", (error) => {
    console.error("Postgres pool error:", error.message);
  });
  return pool;
}

export function getPool() {
  if (!pool) {
    throw new Error("Database is not connected yet. connectDB() must run before any query.");
  }
  return pool;
}

// The validated schema every qualified name in this process targets.
export function getPoolSchema() {
  return poolSchema || getDatabaseSchema();
}

export function isInMemoryPool() {
  return poolKind === "pg-mem";
}

export async function closePool() {
  if (pool) {
    const current = pool;
    pool = null;
    poolKind = null;
    poolSchema = null;
    await current.end();
  }
}

// Host only, for boot logs. Never log the connection string: it contains
// the database password.
export function describeDatabaseUrl(databaseUrl) {
  if (!databaseUrl) {
    return "not set";
  }
  if (databaseUrl.startsWith("pg-mem://")) {
    return "in-memory pg-mem (development/test only, data resets on restart)";
  }
  try {
    const url = new URL(databaseUrl);
    return `${url.hostname}:${url.port || 5432}${url.pathname}`;
  } catch {
    return "configured";
  }
}
