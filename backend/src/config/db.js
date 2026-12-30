import {
  closePool,
  describeDatabaseUrl,
  getPoolSchema,
  initPool,
  isInMemoryPool
} from "../db/pool.js";
import { runMigrations } from "../db/migrate.js";

// Connect to Supabase Postgres (or the dev/test in-memory double), run the
// idempotent schema migration, and verify the connection answers. Throws
// on failure; server.js turns that into a non-zero exit instead of serving
// traffic without a database. All FixHub tables live in the dedicated
// schema (DATABASE_SCHEMA, default "fixhub") inside the shared host
// project; every query uses schema-qualified names, never search_path.
export async function connectDB(databaseUrl, databaseSchema) {
  const pool = await initPool(databaseUrl, databaseSchema);
  await runMigrations();
  await pool.query("select 1");
  console.log(
    `Postgres connected: ${describeDatabaseUrl(databaseUrl)} (schema "${getPoolSchema()}")`
  );
  if (isInMemoryPool()) {
    console.warn("[db] In-memory database in use: all data resets when the backend restarts.");
  }
}

export async function closeDB() {
  await closePool();
}
