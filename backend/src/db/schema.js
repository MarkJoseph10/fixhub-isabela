// Database schema isolation for FixHub.
//
// FixHub shares the existing the-quiet-blade Supabase project with another
// app, so every FixHub table lives in its own Postgres schema (default
// "fixhub") and never in "public" or any other schema of the host project.
// Every SQL statement in the backend uses schema-qualified names built
// here (for example "fixhub"."users"). Nothing relies on search_path:
// the Supabase Transaction pooler (PgBouncer transaction mode) does not
// keep per-connection session state between transactions, so a
// search_path set on connect could silently point at the wrong schema.
// Qualified names are correct on every pooled connection, every time.
//
// DATABASE_SCHEMA is optional and defaults to "fixhub". It is validated
// as a plain lowercase Postgres identifier before it is ever interpolated
// into SQL, and "public" plus system/Supabase-internal schemas are
// refused outright so FixHub can never write into the host project's
// schemas.

export const DEFAULT_DATABASE_SCHEMA = "fixhub";

// Schemas FixHub must never use: the host project's public schema, the
// Postgres catalogs, and Supabase-managed internal schemas.
const RESERVED_SCHEMAS = new Set([
  "public",
  "information_schema",
  "pg_catalog",
  "pg_toast",
  "auth",
  "storage",
  "realtime",
  "extensions",
  "graphql",
  "graphql_public",
  "supabase_migrations",
  "vault",
  "pgsodium",
  "net",
  "cron"
]);

const IDENTIFIER_PATTERN = /^[a-z_][a-z0-9_]{0,62}$/;

export function validateDatabaseSchema(value) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return DEFAULT_DATABASE_SCHEMA;
  }
  const schema = String(value).trim();
  if (!IDENTIFIER_PATTERN.test(schema)) {
    throw new Error(
      `DATABASE_SCHEMA must be a lowercase Postgres identifier ` +
        `(letters, digits, underscore; got "${schema}").`
    );
  }
  if (schema.startsWith("pg_") || RESERVED_SCHEMAS.has(schema)) {
    throw new Error(
      `DATABASE_SCHEMA "${schema}" is reserved. FixHub tables must live in ` +
        `their own schema (default "${DEFAULT_DATABASE_SCHEMA}"), never in ` +
        `public or a system/Supabase-internal schema of the host project.`
    );
  }
  return schema;
}

export function getDatabaseSchema() {
  return validateDatabaseSchema(process.env.DATABASE_SCHEMA);
}

// Table names come from defineModel() calls in backend/src/models; they
// are validated the same way so a table name can never break out of the
// qualified identifier.
export function validateTableName(table) {
  const name = String(table || "");
  if (!IDENTIFIER_PATTERN.test(name)) {
    throw new Error(`Invalid database table name: "${name}".`);
  }
  return name;
}

// "fixhub"."users" — quoted, schema-qualified, search_path independent.
export function qualifiedTable(table, schema = getDatabaseSchema()) {
  return `"${validateDatabaseSchema(schema)}"."${validateTableName(table)}"`;
}

export function qualifiedSchema(schema = getDatabaseSchema()) {
  return `"${validateDatabaseSchema(schema)}"`;
}
