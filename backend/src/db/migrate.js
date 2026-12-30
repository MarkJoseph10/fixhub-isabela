import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { getPool, getPoolSchema, isInMemoryPool } from "./pool.js";
import { DEFAULT_DATABASE_SCHEMA, validateDatabaseSchema } from "./schema.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.join(__dirname, "../../db/schema.sql");

// Runs backend/db/schema.sql. The file is idempotent (create schema/table/
// index if not exists, RLS enable + revoke are repeatable), so running it
// on every boot is safe and means the shared host project needs no manual
// SQL step: set DATABASE_URL, deploy, the fixhub schema and its tables
// appear. MJ can also paste the same file into the Supabase SQL editor of
// the existing the-quiet-blade project; both paths converge.
//
// Schema isolation: every name in schema.sql is qualified with the
// dedicated "fixhub" schema, so this migration never creates or alters
// anything in "public" or any other schema of the host project. When
// DATABASE_SCHEMA overrides the default, the validated name is
// substituted into the file here; the file on disk (and the manual SQL
// editor paste) always says "fixhub".
let inMemoryMigrated = false;

// Substitute a validated non-default schema name into schema.sql. Only
// qualified references are rewritten: "fixhub.<table>", "schema fixhub"
// (revoke on schema / in schema ...), and "exists fixhub;"
// (create schema if not exists ...).
// The schema name has already passed validateDatabaseSchema(), so it is
// a plain identifier and safe to interpolate.
export function renderSchemaSql(sql, databaseSchema) {
  const schema = validateDatabaseSchema(databaseSchema);
  if (schema === DEFAULT_DATABASE_SCHEMA) {
    return sql;
  }
  return sql
    .replace(/\bfixhub\./g, `${schema}.`)
    .replace(/\bschema fixhub\b/g, `schema ${schema}`)
    .replace(/\bexists fixhub;/g, `exists ${schema};`);
}

export async function runMigrations() {
  if (isInMemoryPool() && inMemoryMigrated) {
    // pg-mem throws on a repeated CREATE TABLE IF NOT EXISTS; real
    // Postgres runs the full idempotent file every boot.
    return;
  }
  let sql = renderSchemaSql(fs.readFileSync(schemaPath, "utf8"), getPoolSchema());

  if (isInMemoryPool()) {
    // pg-mem cannot parse row-level-security / revoke statements. Strip
    // only that marked block for the in-memory dev/test double; real
    // Postgres always runs the full file.
    sql = sql.replace(
      /-- BEGIN SUPABASE RLS[\s\S]*?-- END SUPABASE RLS/,
      "-- (RLS block skipped for in-memory pg-mem)"
    );
  }

  const pool = getPool();
  if (isInMemoryPool()) {
    await pool.query(sql);
    inMemoryMigrated = true;
    return;
  }

  // Serialize concurrent boots (e.g. overlapping deploys) so two instances
  // never run DDL at the same time. Transaction-scoped advisory lock
  // inside one explicit transaction: the Supabase Transaction pooler
  // pins a server connection for the whole transaction, while a
  // session-level lock (pg_advisory_lock) would not survive pooling and
  // could leak or unlock on a different server connection. The lock
  // releases automatically on commit/rollback. All DDL names are
  // schema-qualified, so no search_path is needed or set.
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock($1)", [727272001]);
    await client.query(sql);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
