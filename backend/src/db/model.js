// Document model layer over Supabase Postgres JSONB tables.
//
// Why this exists: the app was built on Mongoose with 11 deeply nested
// document models (repair quote/slots/timeline/audit, conversation
// messages/reports, order items/installments, seller/technician profiles)
// and ~180 query call sites across the controllers (find/populate/select/
// sort, $or/$in/$regex/$elemMatch filters, $set/$inc/$pull updates,
// aggregate pipelines, pre-save password hashing, order/repair number
// hooks). Rewriting all of that into normalized relational tables in one
// step would rewrite every controller and put the whole API at risk for a
// database swap. Instead each former collection is one Postgres table
// (id text, data jsonb, created_at, updated_at) with expression/GIN
// indexes (backend/db/schema.sql), and this layer keeps the exact model
// API the controllers already use, so the API and frontend do not change.
// Trade-off, stated plainly: referential integrity and joins live in app
// code (populate), not foreign keys. That matches the old Mongo behaviour,
// keeps this migration safe, and leaves room to normalize hot tables
// (users/orders/repairs) later during the Phase 2 scope cut, when several
// marketplace models go away anyway.
//
// Schema isolation: FixHub shares the existing the-quiet-blade Supabase
// project, so every table lives in the dedicated "fixhub" schema
// (DATABASE_SCHEMA, default "fixhub"; see backend/src/db/schema.js) and
// every SQL statement below uses the schema-qualified name
// ("fixhub"."users"). Nothing relies on search_path, which the Supabase
// Transaction pooler does not preserve between transactions, and nothing
// touches "public" or any other schema of the host project.
//
// Query execution: rows are fetched with SQL pre-filters for _id and
// top-level string equality (index-backed), then the full filter
// (operators, regex, dotted/array paths) is matched in JS. At solo-shop
// volume this is correct and fast enough; the indexes in schema.sql keep
// the common lookups off full scans and support future SQL reporting.

import crypto from "crypto";
import { getPool, getPoolSchema } from "./pool.js";
import { qualifiedTable, validateTableName } from "./schema.js";

// Type markers used in schema definitions, replacing
// mongoose.Schema.Types.ObjectId / Mixed.
export class ObjectId {}
export class Mixed {}

export function newObjectId() {
  return crypto.randomBytes(12).toString("hex");
}

export function isValidObjectId(value) {
  return typeof value === "string" && /^[0-9a-fA-F]{24}$/.test(value);
}

const modelRegistry = new Map();

export class Schema {
  constructor(definition, options = {}) {
    this.definition = definition;
    this.options = options;
    this.hooks = { validate: [], save: [] };
    this.methods = {};
    this.indexes = [];
  }

  pre(event, fn) {
    if (!this.hooks[event]) {
      this.hooks[event] = [];
    }
    this.hooks[event].push(fn);
    return this;
  }

  index(spec) {
    // Recorded for parity with the old schema files; the real indexes
    // live in backend/db/schema.sql.
    this.indexes.push(spec);
    return this;
  }
}

// ---------------------------------------------------------------------------
// Schema definition parsing
// ---------------------------------------------------------------------------

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);
}

function parseField(raw) {
  if (raw instanceof Schema) {
    return { kind: "subdoc", schema: raw, spec: {} };
  }
  if (Array.isArray(raw)) {
    return { kind: "array", element: parseArrayElement(raw[0]), spec: {} };
  }
  if (raw === String || raw === Number || raw === Boolean || raw === Date || raw === ObjectId || raw === Mixed) {
    return { kind: "scalar", type: raw, spec: {} };
  }
  if (isPlainObject(raw) && "type" in raw) {
    const { type, ...spec } = raw;
    if (type instanceof Schema) {
      return { kind: "subdoc", schema: type, spec };
    }
    if (Array.isArray(type)) {
      return { kind: "array", element: parseArrayElement(type[0]), spec };
    }
    return { kind: "scalar", type, spec };
  }
  if (isPlainObject(raw)) {
    // Nested path group, e.g. sellerProfile: { storeName: String, ... }
    return { kind: "nested", definition: raw, spec: {} };
  }
  return { kind: "scalar", type: Mixed, spec: {} };
}

function parseArrayElement(raw) {
  if (raw instanceof Schema) {
    return { kind: "subdoc", schema: raw, spec: {} };
  }
  if (raw === String || raw === Number || raw === Boolean || raw === Date || raw === ObjectId || raw === Mixed) {
    return { kind: "scalar", type: raw, spec: {} };
  }
  if (isPlainObject(raw) && "type" in raw) {
    const { type, ...spec } = raw;
    return { kind: "scalar", type, spec };
  }
  if (isPlainObject(raw)) {
    // Array of plain objects, e.g. locationFees: [{ label, keyword, fee }]
    return { kind: "subdoc", schema: new Schema(raw, { _id: true }), spec: {} };
  }
  return { kind: "scalar", type: Mixed, spec: {} };
}

function parseDefinition(definition) {
  const fields = {};
  for (const [name, raw] of Object.entries(definition)) {
    fields[name] = parseField(raw);
  }
  return fields;
}

// ---------------------------------------------------------------------------
// Casting / defaults
// ---------------------------------------------------------------------------

function cloneValue(value) {
  if (value === null || value === undefined) {
    return value;
  }
  if (value instanceof Date) {
    return new Date(value.getTime());
  }
  if (Array.isArray(value)) {
    return value.map(cloneValue);
  }
  if (isPlainObject(value)) {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = cloneValue(entry);
    }
    return out;
  }
  return value;
}

function resolveDefault(spec) {
  if (!("default" in spec)) {
    return undefined;
  }
  const value = typeof spec.default === "function" ? spec.default() : spec.default;
  return cloneValue(value);
}

function castScalar(type, value, spec) {
  if (value === null || value === undefined) {
    return value;
  }
  if (type === String) {
    let text = typeof value === "string" ? value : String(value);
    if (spec.trim) {
      text = text.trim();
    }
    if (spec.lowercase) {
      text = text.toLowerCase();
    }
    return text;
  }
  if (type === Number) {
    const num = typeof value === "number" ? value : Number(value);
    if (Number.isNaN(num)) {
      throw new Error(`Cast to Number failed for value "${value}"`);
    }
    return num;
  }
  if (type === Boolean) {
    if (typeof value === "string") {
      return value.toLowerCase() === "true";
    }
    return Boolean(value);
  }
  if (type === Date) {
    if (value === "") {
      return null;
    }
    const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new Error(`Cast to Date failed for value "${value}"`);
    }
    return date;
  }
  if (type === ObjectId) {
    if (value === "") {
      return null;
    }
    if (isPlainObject(value) || value instanceof Object) {
      // Populated document or { _id } shape: store only the id.
      if (value._id !== undefined && value._id !== null) {
        return String(value._id);
      }
    }
    return String(value);
  }
  return cloneValue(value); // Mixed
}

function withToObject(obj) {
  Object.defineProperty(obj, "toObject", {
    value: function toObject() {
      return plainClone(this);
    },
    enumerable: false,
    writable: true,
    configurable: true
  });
  return obj;
}

function plainClone(value) {
  if (value === null || value === undefined) {
    return value;
  }
  if (value instanceof Date) {
    return new Date(value.getTime());
  }
  if (Array.isArray(value)) {
    return value.map(plainClone);
  }
  if (value instanceof Document) {
    // Populated reference: apply its toJSON transform so private fields
    // (password hashes, payout details) can never ride along.
    return value.toJSON();
  }
  if (typeof value === "object") {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = plainClone(entry);
    }
    return out;
  }
  return value;
}

function buildSubdoc(schema, value, applyDefaults) {
  const fields = parseDefinition(schema.definition);
  const source = isPlainObject(value) ? value : {};
  const out = {};
  if (schema.options._id !== false) {
    out._id = source._id !== undefined && source._id !== null ? String(source._id) : newObjectId();
  } else if (source._id !== undefined && fields._id) {
    // Explicit _id field in the definition (installment payments).
    out._id = castField(fields._id, source._id, applyDefaults);
  } else if (fields._id && applyDefaults) {
    const fallback = resolveDefault(fields._id.spec);
    if (fallback !== undefined) {
      out._id = castField(fields._id, fallback, applyDefaults);
    }
  }
  for (const [name, field] of Object.entries(fields)) {
    if (name === "_id") {
      continue;
    }
    const casted = castField(field, source[name], applyDefaults);
    if (casted !== undefined) {
      out[name] = casted;
    }
  }
  if (schema.options.timestamps) {
    const now = new Date();
    out.createdAt = source.createdAt ? castScalar(Date, source.createdAt, {}) : now;
    out.updatedAt = source.updatedAt ? castScalar(Date, source.updatedAt, {}) : out.createdAt;
  }
  return withToObject(out);
}

function castField(field, value, applyDefaults) {
  if (value === undefined) {
    if (!applyDefaults) {
      return undefined;
    }
    const fallback = resolveDefault(field.spec);
    if (fallback !== undefined) {
      value = fallback;
    } else if (field.kind === "array") {
      value = [];
    } else if (field.kind === "nested") {
      value = {};
    } else {
      return undefined;
    }
  }
  if (value === null) {
    return null;
  }
  switch (field.kind) {
    case "scalar":
      return castScalar(field.type, value, field.spec);
    case "array": {
      const items = Array.isArray(value) ? value : [value];
      return items.map((item) => castArrayElement(field.element, item, applyDefaults));
    }
    case "subdoc":
      return buildSubdoc(field.schema, value, applyDefaults);
    case "nested": {
      const fields = parseDefinition(field.definition);
      const source = isPlainObject(value) ? value : {};
      const out = {};
      for (const [name, subField] of Object.entries(fields)) {
        const casted = castField(subField, source[name], applyDefaults);
        if (casted !== undefined) {
          out[name] = casted;
        }
      }
      return withToObject(out);
    }
    default:
      return cloneValue(value);
  }
}

function castArrayElement(element, value, applyDefaults) {
  if (value === null || value === undefined) {
    return value;
  }
  if (element.kind === "subdoc") {
    return buildSubdoc(element.schema, value, applyDefaults);
  }
  return castScalar(element.type, value, element.spec);
}

// ---------------------------------------------------------------------------
// Validation (required / enum / min / max), run on save like Mongoose
// ---------------------------------------------------------------------------

function validateFields(fields, data, prefix, errors) {
  for (const [name, field] of Object.entries(fields)) {
    const pathName = prefix ? `${prefix}.${name}` : name;
    const value = data ? data[name] : undefined;
    const spec = field.spec || {};
    if (spec.required && (value === undefined || value === null || value === "")) {
      errors.push(`Path \`${pathName}\` is required.`);
      continue;
    }
    if (value === undefined || value === null) {
      continue;
    }
    if (spec.enum && !spec.enum.includes(value)) {
      errors.push(`\`${value}\` is not a valid enum value for path \`${pathName}\`.`);
    }
    if (typeof value === "number") {
      if (spec.min !== undefined && value < spec.min) {
        errors.push(`Path \`${pathName}\` (${value}) is less than minimum allowed value (${spec.min}).`);
      }
      if (spec.max !== undefined && value > spec.max) {
        errors.push(`Path \`${pathName}\` (${value}) is more than maximum allowed value (${spec.max}).`);
      }
    }
    if (field.kind === "nested" && isPlainObject(value)) {
      validateFields(parseDefinition(field.definition), value, pathName, errors);
    } else if (field.kind === "subdoc" && isPlainObject(value)) {
      validateFields(parseDefinition(field.schema.definition), value, pathName, errors);
    } else if (field.kind === "array" && field.element.kind === "subdoc" && Array.isArray(value)) {
      value.forEach((item, index) => {
        if (isPlainObject(item)) {
          validateFields(
            parseDefinition(field.element.schema.definition),
            item,
            `${pathName}.${index}`,
            errors
          );
        }
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Filter matching ($or/$and/$in/$nin/$ne/$gt/$gte/$lt/$lte/$regex/$exists/
// $elemMatch/$type, dotted paths through arrays, array-contains equality)
// ---------------------------------------------------------------------------

function getPathValues(data, pathName) {
  const segments = pathName.split(".");
  let current = [data];
  for (const segment of segments) {
    const next = [];
    for (const value of current) {
      if (Array.isArray(value)) {
        if (/^\d+$/.test(segment)) {
          const item = value[Number(segment)];
          if (item !== undefined) {
            next.push(item);
          }
        } else {
          for (const item of value) {
            if (isPlainObject(item) && item[segment] !== undefined) {
              next.push(item[segment]);
            }
          }
        }
      } else if (isPlainObject(value) && value[segment] !== undefined) {
        next.push(value[segment]);
      }
    }
    current = next;
    if (!current.length) {
      break;
    }
  }
  return current;
}

function normalizeComparable(value) {
  if (value instanceof Date) {
    return value.getTime();
  }
  if (value !== null && typeof value === "object" && value._id !== undefined && !(value instanceof RegExp)) {
    // A document passed as a filter value matches by its id.
    return String(value._id);
  }
  return value;
}

function valuesEqual(left, right) {
  const a = normalizeComparable(left);
  const b = normalizeComparable(right);
  if (a instanceof Date || b instanceof Date) {
    return new Date(a).getTime() === new Date(b).getTime();
  }
  // Stored dates are ISO strings; a Date filter must match them by time.
  if (typeof a === "number" && typeof b === "string" && /^\d{4}-\d{2}-\d{2}T/.test(b)) {
    return a === new Date(b).getTime();
  }
  if (typeof b === "number" && typeof a === "string" && /^\d{4}-\d{2}-\d{2}T/.test(a)) {
    return new Date(a).getTime() === b;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return a === b;
}

function compareValues(left, right) {
  const a = normalizeComparable(left);
  const b = normalizeComparable(right);
  const aTime = a instanceof Date ? a.getTime() : typeof a === "string" && /^\d{4}-\d{2}-\d{2}T/.test(a) && b instanceof Date ? new Date(a).getTime() : null;
  const bTime = b instanceof Date ? b.getTime() : typeof b === "string" && /^\d{4}-\d{2}-\d{2}T/.test(b) && a instanceof Date ? new Date(b).getTime() : null;
  if (aTime !== null || bTime !== null) {
    const av = aTime !== null ? aTime : a;
    const bv = bTime !== null ? bTime : b;
    return av < bv ? -1 : av > bv ? 1 : 0;
  }
  if (typeof a === "number" && typeof b === "number") {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  const as = String(a);
  const bs = String(b);
  return as < bs ? -1 : as > bs ? 1 : 0;
}

function matchCondition(values, condition) {
  // values: every value found at the path (empty = path missing)
  if (condition instanceof RegExp) {
    return values.some((value) =>
      Array.isArray(value)
        ? value.some((item) => typeof item === "string" && condition.test(item))
        : typeof value === "string" && condition.test(value)
    );
  }
  if (isPlainObject(condition) && Object.keys(condition).some((key) => key.startsWith("$"))) {
    for (const [operator, operand] of Object.entries(condition)) {
      switch (operator) {
        case "$options":
          break; // handled with $regex
        case "$regex": {
          const regex = operand instanceof RegExp ? operand : new RegExp(operand, condition.$options || "");
          const matched = values.some((value) =>
            Array.isArray(value)
              ? value.some((item) => typeof item === "string" && regex.test(item))
              : typeof value === "string" && regex.test(value)
          );
          if (!matched) return false;
          break;
        }
        case "$exists":
          if (Boolean(operand) !== (values.length > 0)) return false;
          break;
        case "$eq":
          if (!matchEquality(values, operand)) return false;
          break;
        case "$ne":
          if (matchEquality(values, operand)) return false;
          break;
        case "$in":
          if (!operand.some((candidate) => matchEquality(values, candidate))) return false;
          break;
        case "$nin":
          if (operand.some((candidate) => matchEquality(values, candidate))) return false;
          break;
        case "$gt":
          if (!values.some((value) => anyCompare(value, operand, (c) => c > 0))) return false;
          break;
        case "$gte":
          if (!values.some((value) => anyCompare(value, operand, (c) => c >= 0))) return false;
          break;
        case "$lt":
          if (!values.some((value) => anyCompare(value, operand, (c) => c < 0))) return false;
          break;
        case "$lte":
          if (!values.some((value) => anyCompare(value, operand, (c) => c <= 0))) return false;
          break;
        case "$elemMatch": {
          const matched = values.some(
            (value) =>
              Array.isArray(value) &&
              value.some((item) => (isPlainObject(item) ? matchesFilter(item, operand) : matchCondition([item], operand)))
          );
          if (!matched) return false;
          break;
        }
        case "$type": {
          const typeName = operand;
          const matched = values.some((value) => {
            if (typeName === "string") return typeof value === "string";
            if (typeName === "number") return typeof value === "number";
            if (typeName === "bool" || typeName === "boolean") return typeof value === "boolean";
            if (typeName === "array") return Array.isArray(value);
            if (typeName === "object") return isPlainObject(value);
            if (typeName === "null") return value === null;
            return false;
          });
          if (!matched) return false;
          break;
        }
        default:
          throw new Error(`Unsupported filter operator: ${operator}`);
      }
    }
    return true;
  }
  return matchEquality(values, condition);
}

function anyCompare(value, operand, predicate) {
  if (Array.isArray(value)) {
    return value.some((item) => predicate(compareValues(item, operand)));
  }
  if (value === null || value === undefined) {
    return false;
  }
  return predicate(compareValues(value, operand));
}

function matchEquality(values, expected) {
  if (expected === null || expected === undefined) {
    // Mongo semantics: null matches null or missing.
    return values.length === 0 || values.some((value) => value === null || value === undefined);
  }
  return values.some((value) =>
    Array.isArray(value)
      ? value.some((item) => valuesEqual(item, expected)) || valuesEqual(value, expected)
      : valuesEqual(value, expected)
  );
}

export function matchesFilter(data, filter) {
  if (!filter || !Object.keys(filter).length) {
    return true;
  }
  for (const [key, condition] of Object.entries(filter)) {
    if (key === "$or") {
      if (!condition.some((sub) => matchesFilter(data, sub))) return false;
    } else if (key === "$and") {
      if (!condition.every((sub) => matchesFilter(data, sub))) return false;
    } else if (key === "$nor") {
      if (condition.some((sub) => matchesFilter(data, sub))) return false;
    } else {
      const values = getPathValues(data, key);
      if (!matchCondition(values, condition)) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------
// Update operators ($set/$unset/$inc/$push/$addToSet/$pull, plain = $set)
// ---------------------------------------------------------------------------

function setPathValue(data, pathName, value) {
  const segments = pathName.split(".");
  let current = data;
  for (let i = 0; i < segments.length - 1; i += 1) {
    const segment = segments[i];
    if (Array.isArray(current) && /^\d+$/.test(segment)) {
      current = current[Number(segment)];
    } else {
      if (!isPlainObject(current[segment]) && !Array.isArray(current[segment])) {
        current[segment] = {};
      }
      current = current[segment];
    }
  }
  const last = segments[segments.length - 1];
  if (Array.isArray(current) && /^\d+$/.test(last)) {
    current[Number(last)] = value;
  } else {
    current[last] = value;
  }
}

function unsetPathValue(data, pathName) {
  const segments = pathName.split(".");
  let current = data;
  for (let i = 0; i < segments.length - 1; i += 1) {
    current = current ? current[segments[i]] : undefined;
  }
  if (current) {
    delete current[segments[segments.length - 1]];
  }
}

function applyUpdate(data, update) {
  const out = cloneValue(data);
  const operators = {};
  const plainSet = {};
  for (const [key, value] of Object.entries(update || {})) {
    if (key.startsWith("$")) {
      operators[key] = value;
    } else {
      plainSet[key] = value;
    }
  }
  if (Object.keys(plainSet).length) {
    operators.$set = { ...(operators.$set || {}), ...plainSet };
  }
  for (const [operator, changes] of Object.entries(operators)) {
    for (const [pathName, value] of Object.entries(changes || {})) {
      if (operator === "$set") {
        setPathValue(out, pathName, cloneValue(value));
      } else if (operator === "$unset") {
        unsetPathValue(out, pathName);
      } else if (operator === "$inc") {
        const current = getPathValues(out, pathName)[0];
        setPathValue(out, pathName, (typeof current === "number" ? current : 0) + Number(value || 0));
      } else if (operator === "$push" || operator === "$addToSet") {
        const current = getPathValues(out, pathName)[0];
        const list = Array.isArray(current) ? [...current] : [];
        const additions = isPlainObject(value) && Array.isArray(value.$each) ? value.$each : [value];
        for (const addition of additions) {
          if (operator === "$addToSet" && list.some((item) => valuesEqual(item, addition))) {
            continue;
          }
          list.push(cloneValue(addition));
        }
        setPathValue(out, pathName, list);
      } else if (operator === "$pull") {
        const current = getPathValues(out, pathName)[0];
        if (Array.isArray(current)) {
          const kept = current.filter((item) => {
            if (isPlainObject(value) && isPlainObject(item) && !Object.keys(value).some((k) => k.startsWith("$"))) {
              return !matchesFilter(item, value);
            }
            return !matchCondition([item], value);
          });
          setPathValue(out, pathName, kept);
        }
      } else {
        throw new Error(`Unsupported update operator: ${operator}`);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Sorting / projection
// ---------------------------------------------------------------------------

function sortValue(data, pathName) {
  const values = getPathValues(data, pathName);
  return values.length ? values[0] : undefined;
}

function compareForSort(left, right) {
  if (left === undefined || left === null) {
    return right === undefined || right === null ? 0 : -1;
  }
  if (right === undefined || right === null) {
    return 1;
  }
  if (typeof left === "boolean" && typeof right === "boolean") {
    return left === right ? 0 : left ? 1 : -1;
  }
  return compareValues(left, right);
}

function sortRows(rows, sortSpec) {
  if (!sortSpec || !Object.keys(sortSpec).length) {
    return rows;
  }
  const entries = Object.entries(sortSpec);
  return [...rows].sort((a, b) => {
    for (const [pathName, direction] of entries) {
      const result = compareForSort(sortValue(a.data, pathName), sortValue(b.data, pathName));
      if (result !== 0) {
        return direction === -1 || direction === "desc" || direction === "descending" ? -result : result;
      }
    }
    return 0;
  });
}

function parseSelect(select) {
  if (!select) {
    return null;
  }
  const parts = Array.isArray(select) ? select : String(select).split(/\s+/).filter(Boolean);
  const include = [];
  const exclude = [];
  for (const part of parts) {
    if (part.startsWith("-")) {
      exclude.push(part.slice(1));
    } else {
      include.push(part);
    }
  }
  return { include, exclude };
}

function pickPath(source, pathName, target) {
  const segments = pathName.split(".");
  let currentSource = source;
  let currentTarget = target;
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    if (!isPlainObject(currentSource) || !(segment in currentSource)) {
      return;
    }
    if (i === segments.length - 1) {
      currentTarget[segment] = cloneValue(currentSource[segment]);
    } else {
      if (!isPlainObject(currentTarget[segment])) {
        currentTarget[segment] = {};
      }
      currentTarget = currentTarget[segment];
      currentSource = currentSource[segment];
    }
  }
}

function applySelect(data, select) {
  const parsed = parseSelect(select);
  if (!parsed) {
    return cloneValue(data);
  }
  if (parsed.include.length) {
    const out = {};
    if (!parsed.exclude.includes("_id") && data._id !== undefined) {
      out._id = data._id;
    }
    for (const pathName of parsed.include) {
      pickPath(data, pathName, out);
    }
    return out;
  }
  const out = cloneValue(data);
  for (const pathName of parsed.exclude) {
    unsetPathValue(out, pathName);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Row access (SQL pre-filter + JS filter match)
// ---------------------------------------------------------------------------

function sqlPrefilter(model, filter) {
  const clauses = [];
  const params = [];
  if (!filter || typeof filter !== "object") {
    return { clauses, params };
  }
  const fields = parseDefinition(model.schema.definition);
  for (const [key, condition] of Object.entries(filter)) {
    if (key.startsWith("$")) {
      continue;
    }
    if (key === "_id") {
      if (typeof condition === "string") {
        params.push(condition);
        clauses.push(`id = $${params.length}`);
      } else if (
        isPlainObject(condition) &&
        Array.isArray(condition.$in) &&
        condition.$in.length &&
        condition.$in.every((v) => typeof v === "string")
      ) {
        const placeholders = condition.$in.map((value) => {
          params.push(value);
          return `$${params.length}`;
        });
        clauses.push(`id in (${placeholders.join(", ")})`);
      }
      continue;
    }
    if (key.includes(".")) {
      continue;
    }
    const field = fields[key];
    const isStringField =
      field && field.kind === "scalar" && (field.type === String || field.type === ObjectId);
    if (!isStringField) {
      continue;
    }
    if (typeof condition === "string") {
      params.push(condition);
      clauses.push(`data->>'${key}' = $${params.length}`);
    } else if (
      isPlainObject(condition) &&
      Array.isArray(condition.$in) &&
      condition.$in.length &&
      condition.$in.every((v) => typeof v === "string")
    ) {
      const placeholders = condition.$in.map((value) => {
        params.push(value);
        return `$${params.length}`;
      });
      clauses.push(`data->>'${key}' in (${placeholders.join(", ")})`);
    }
  }
  return { clauses, params };
}

async function fetchRows(model, filter, { client = null, forUpdate = false } = {}) {
  const runner = client || getPool();
  const { clauses, params } = sqlPrefilter(model, filter);
  const where = clauses.length ? ` where ${clauses.join(" and ")}` : "";
  const lock = forUpdate ? " for update" : "";
  const result = await runner.query(
    `select id, data from ${model.qualifiedTable}${where} order by seq asc${lock}`,
    params
  );
  return result.rows
    .map((row) => ({ id: row.id, data: typeof row.data === "string" ? JSON.parse(row.data) : row.data }))
    .filter((row) => matchesFilter(row.data, filter));
}

function duplicateKeyError(model, field, value) {
  const error = new Error(
    `E11000 duplicate key error collection: ${model.table} index: ${field} dup key: { ${field}: "${value}" }`
  );
  error.code = 11000;
  error.keyPattern = { [field]: 1 };
  error.keyValue = { [field]: value };
  return error;
}

function translatePgError(model, error) {
  if (error && error.code === "23505") {
    const detail = `${error.constraint || ""} ${error.detail || ""} ${error.message || ""}`;
    const known = [
      ["users_email_unique", "email"],
      ["products_slug_unique", "slug"],
      ["orders_order_number_unique", "orderNumber"],
      ["repair_requests_request_number_unique", "requestNumber"],
      ["repair_requests_submission_dedupe_unique", "submissionDedupeKey"],
      ["newsletter_subscribers_email_unique", "email"]
    ];
    for (const [indexName, field] of known) {
      if (detail.includes(indexName)) {
        return duplicateKeyError(model, field, "");
      }
    }
    return duplicateKeyError(model, "_id", "");
  }
  return error;
}

async function assertUnique(model, plain, excludeId, client = null) {
  const fields = parseDefinition(model.schema.definition);
  for (const [name, field] of Object.entries(fields)) {
    if (!field.spec || !field.spec.unique) {
      continue;
    }
    const value = plain[name];
    if (value === undefined || value === null || value === "") {
      continue;
    }
    const rows = await fetchRows(model, {}, { client });
    const clash = rows.some((row) => {
      if (excludeId && row.id === excludeId) {
        return false;
      }
      const existing = row.data[name];
      if (existing === undefined || existing === null || existing === "") {
        return false;
      }
      return field.spec.lowercase || name === "email"
        ? String(existing).toLowerCase() === String(value).toLowerCase()
        : existing === value;
    });
    if (clash) {
      throw duplicateKeyError(model, name, value);
    }
  }
}

function toStoredData(plain) {
  return JSON.parse(JSON.stringify(plain));
}

async function writeRow(model, plain, { client = null, insertOnly = false } = {}) {
  const runner = client || getPool();
  const stored = toStoredData(plain);
  const createdAt = stored.createdAt || new Date().toISOString();
  const updatedAt = stored.updatedAt || createdAt;
  try {
    if (insertOnly) {
      await runner.query(
        `insert into ${model.qualifiedTable} (id, data, created_at, updated_at) values ($1, $2::jsonb, $3, $4)`,
        [plain._id, JSON.stringify(stored), createdAt, updatedAt]
      );
      return;
    }
    const result = await runner.query(
      `update ${model.qualifiedTable} set data = $2::jsonb, created_at = $3, updated_at = $4 where id = $1`,
      [plain._id, JSON.stringify(stored), createdAt, updatedAt]
    );
    if (!result.rowCount) {
      await runner.query(
        `insert into ${model.qualifiedTable} (id, data, created_at, updated_at) values ($1, $2::jsonb, $3, $4)`,
        [plain._id, JSON.stringify(stored), createdAt, updatedAt]
      );
    }
  } catch (error) {
    throw translatePgError(model, error);
  }
}

function deepMerge(base, overlay) {
  const out = cloneValue(base);
  for (const [key, value] of Object.entries(overlay)) {
    if (value === undefined) {
      continue;
    }
    if (isPlainObject(value) && isPlainObject(out[key])) {
      out[key] = deepMerge(out[key], value);
    } else {
      out[key] = cloneValue(value);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Document
// ---------------------------------------------------------------------------

class Document {
  constructor(model, data = {}, options = {}) {
    const { isNew = true, partial = false, applyDefaults = true } = options;
    Object.defineProperty(this, "__model", { value: model, enumerable: false });
    Object.defineProperty(this, "__isNew", { value: isNew, enumerable: false, writable: true });
    Object.defineProperty(this, "__partial", { value: partial, enumerable: false, writable: true });
    Object.defineProperty(this, "__original", {
      value: isNew ? {} : toStoredData(plainClone(data)),
      enumerable: false,
      writable: true
    });

    const fields = parseDefinition(model.schema.definition);
    this._id = data._id !== undefined && data._id !== null ? String(data._id) : newObjectId();
    for (const [name, field] of Object.entries(fields)) {
      const casted = castField(field, data[name], applyDefaults);
      if (casted !== undefined) {
        this[name] = casted;
      }
    }
    if (data.createdAt !== undefined) {
      this.createdAt = castScalar(Date, data.createdAt, {});
    }
    if (data.updatedAt !== undefined) {
      this.updatedAt = castScalar(Date, data.updatedAt, {});
    }
  }

  get id() {
    return this._id ? String(this._id) : undefined;
  }

  get isNew() {
    return this.__isNew;
  }

  isModified(pathName) {
    const current = toStoredData(this.toObject());
    if (!pathName) {
      return JSON.stringify(current) !== JSON.stringify(this.__original);
    }
    return JSON.stringify(getPathValues(current, pathName)) !== JSON.stringify(getPathValues(this.__original, pathName));
  }

  toObject() {
    const model = this.__model;
    const fields = parseDefinition(model.schema.definition);
    const out = { _id: this._id };
    for (const name of Object.keys(fields)) {
      if (this[name] !== undefined) {
        out[name] = plainClone(this[name]);
      }
    }
    if (this.createdAt !== undefined) {
      out.createdAt = plainClone(this.createdAt);
    }
    if (this.updatedAt !== undefined) {
      out.updatedAt = plainClone(this.updatedAt);
    }
    return out;
  }

  toJSON() {
    const plain = this.toObject();
    const transform = this.__model.schema.options.toJSON && this.__model.schema.options.toJSON.transform;
    return transform ? transform(this, plain) : plain;
  }

  async populate(spec) {
    await populateDocs(this.__model, [this], spec);
    return this;
  }

  async deleteOne() {
    await getPool().query(`delete from ${this.__model.qualifiedTable} where id = $1`, [this._id]);
    return { acknowledged: true, deletedCount: 1 };
  }

  async save() {
    const model = this.__model;
    // Normalize through the schema (defaults, subdocument ids, trim /
    // lowercase, depopulate references back to ids).
    this.__normalize();
    for (const hook of model.schema.hooks.validate || []) {
      await runHook(hook, this);
    }
    this.__normalize();
    const errors = [];
    validateFields(parseDefinition(model.schema.definition), this.toObject(), "", errors);
    if (errors.length) {
      const error = new Error(`${model.modelName} validation failed: ${errors.join(" ")}`);
      error.name = "ValidationError";
      throw error;
    }
    const now = new Date();
    if (model.schema.options.timestamps) {
      if (this.__isNew && !this.createdAt) {
        this.createdAt = now;
      }
      this.updatedAt = now;
    }
    for (const hook of model.schema.hooks.save || []) {
      await runHook(hook, this);
    }
    this.__normalize();

    const plain = this.toObject();
    if (this.__partial && !this.__isNew) {
      // Projected document (e.g. select("-password")): merge over the
      // stored row so fields that were never loaded are not erased.
      const client = await getPool().connect();
      try {
        await client.query("begin");
        const rows = await fetchRows(model, { _id: this._id }, { client, forUpdate: true });
        const merged = rows.length ? deepMerge(rows[0].data, toStoredData(plain)) : plain;
        await assertUnique(model, merged, this._id, client);
        await writeRow(model, merged, { client });
        await client.query("commit");
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    } else {
      await assertUnique(model, plain, this.__isNew ? null : this._id);
      await writeRow(model, plain, { insertOnly: this.__isNew });
    }
    this.__isNew = false;
    this.__original = toStoredData(this.toObject());
    return this;
  }

  __normalize() {
    const model = this.__model;
    const fields = parseDefinition(model.schema.definition);
    for (const [name, field] of Object.entries(fields)) {
      const casted = castField(field, this[name], !this.__partial);
      if (casted === undefined) {
        delete this[name];
      } else {
        this[name] = casted;
      }
    }
  }
}

function runHook(hook, doc) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (error) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve();
    };
    try {
      const result = hook.call(doc, done);
      if (result && typeof result.then === "function") {
        result.then(() => done(), done);
      } else if (hook.length === 0) {
        done();
      }
    } catch (error) {
      done(error);
    }
  });
}

// ---------------------------------------------------------------------------
// Populate (reference resolution, including nested/array paths)
// ---------------------------------------------------------------------------

function resolveRefModel(model, pathName) {
  const segments = pathName.split(".");
  let fields = parseDefinition(model.schema.definition);
  let field = null;
  for (let i = 0; i < segments.length; i += 1) {
    field = fields[segments[i]];
    if (!field) {
      throw new Error(`Cannot populate path "${pathName}" on ${model.modelName}: unknown path`);
    }
    if (i === segments.length - 1) {
      break;
    }
    if (field.kind === "nested") {
      fields = parseDefinition(field.definition);
    } else if (field.kind === "subdoc") {
      fields = parseDefinition(field.schema.definition);
    } else if (field.kind === "array" && field.element.kind === "subdoc") {
      fields = parseDefinition(field.element.schema.definition);
    } else {
      throw new Error(`Cannot populate path "${pathName}" on ${model.modelName}`);
    }
  }
  const refName = field.spec && field.spec.ref ? field.spec.ref : field.element && field.element.spec ? field.element.spec.ref : null;
  if (!refName || !modelRegistry.has(refName)) {
    throw new Error(`Cannot populate path "${pathName}" on ${model.modelName}: no ref registered`);
  }
  return modelRegistry.get(refName);
}

function collectRefSlots(container, segments, slots) {
  if (!container || typeof container !== "object") {
    return;
  }
  const [head, ...rest] = segments;
  if (Array.isArray(container)) {
    for (const item of container) {
      collectRefSlots(item, segments, slots);
    }
    return;
  }
  if (!rest.length) {
    slots.push({ parent: container, key: head });
    return;
  }
  const next = container[head];
  if (Array.isArray(next)) {
    for (const item of next) {
      collectRefSlots(item, rest, slots);
    }
  } else if (next && typeof next === "object") {
    collectRefSlots(next, rest, slots);
  }
}

async function populateDocs(model, docs, spec) {
  if (!spec || !docs.length) {
    return docs;
  }
  const specs = (Array.isArray(spec) ? spec : [spec]).map((entry) =>
    typeof entry === "string" ? { path: entry } : entry
  );
  for (const entry of specs) {
    const targetModel = resolveRefModel(model, entry.path);
    const slots = [];
    for (const doc of docs) {
      collectRefSlots(doc, entry.path.split("."), slots);
    }
    const ids = [
      ...new Set(
        slots
          .map((slot) => slot.parent[slot.key])
          .filter((value) => value !== null && value !== undefined && value !== "")
          .map((value) => String(value && value._id !== undefined ? value._id : value))
      )
    ];
    const byId = new Map();
    if (ids.length) {
      const rows = await fetchRows(targetModel, { _id: { $in: ids } });
      for (const row of rows) {
        byId.set(row.id, row.data);
      }
    }
    const assigned = [];
    for (const slot of slots) {
      const current = slot.parent[slot.key];
      if (current === null || current === undefined || current === "") {
        continue;
      }
      const id = String(current && current._id !== undefined ? current._id : current);
      const data = byId.get(id);
      if (!data) {
        slot.parent[slot.key] = null;
        continue;
      }
      const projected = entry.select ? applySelect(data, entry.select) : data;
      const populated = new targetModel(projected, {
        isNew: false,
        partial: Boolean(entry.select),
        applyDefaults: !entry.select
      });
      slot.parent[slot.key] = populated;
      assigned.push(populated);
    }
    if (entry.populate && assigned.length) {
      await populateDocs(targetModel, assigned, entry.populate);
    }
  }
  return docs;
}

// ---------------------------------------------------------------------------
// Aggregate (the pipeline stages this codebase uses: $match, $unwind,
// $group with $sum/$avg/$addToSet, $project with $ifNull, $sort, $limit)
// ---------------------------------------------------------------------------

function evalExpression(data, expression) {
  if (typeof expression === "string" && expression.startsWith("$")) {
    const values = getPathValues(data, expression.slice(1));
    return values.length ? values[0] : undefined;
  }
  if (isPlainObject(expression)) {
    const keys = Object.keys(expression);
    if (keys.length === 1 && keys[0].startsWith("$")) {
      const operator = keys[0];
      const operand = expression[operator];
      if (operator === "$toLower") {
        const value = evalExpression(data, operand);
        return value === undefined || value === null ? value : String(value).toLowerCase();
      }
      if (operator === "$toUpper") {
        const value = evalExpression(data, operand);
        return value === undefined || value === null ? value : String(value).toUpperCase();
      }
      if (operator === "$ifNull") {
        const [valueExpr, fallbackExpr] = operand;
        const value = evalExpression(data, valueExpr);
        return value === undefined || value === null ? evalExpression(data, fallbackExpr) : value;
      }
      if (operator === "$literal") {
        return operand;
      }
    }
    const out = {};
    for (const [key, value] of Object.entries(expression)) {
      out[key] = evalExpression(data, value);
    }
    return out;
  }
  return expression;
}

async function runAggregate(model, pipeline) {
  const rows = await fetchRows(model, {});
  let docs = rows.map((row) => cloneValue(row.data));
  for (const stage of pipeline || []) {
    const [operator, spec] = Object.entries(stage)[0];
    if (operator === "$match") {
      docs = docs.filter((doc) => matchesFilter(doc, spec));
    } else if (operator === "$unwind") {
      const pathName = typeof spec === "string" ? spec.replace(/^\$/, "") : spec.path.replace(/^\$/, "");
      const preserve = isPlainObject(spec) && spec.preserveNullAndEmptyArrays;
      const unwound = [];
      for (const doc of docs) {
        const values = getPathValues(doc, pathName);
        const list = values.length && Array.isArray(values[0]) ? values[0] : [];
        if (!list.length) {
          if (preserve) unwound.push(doc);
          continue;
        }
        for (const item of list) {
          const copy = cloneValue(doc);
          setPathValue(copy, pathName, cloneValue(item));
          unwound.push(copy);
        }
      }
      docs = unwound;
    } else if (operator === "$group") {
      const groups = new Map();
      for (const doc of docs) {
        const idValue = spec._id === null ? null : evalExpression(doc, spec._id);
        const key = JSON.stringify(idValue === undefined ? null : idValue);
        if (!groups.has(key)) {
          const initial = { _id: idValue === undefined ? null : idValue };
          for (const field of Object.keys(spec)) {
            if (field === "_id") continue;
            const accumulator = Object.keys(spec[field])[0];
            initial[field] = accumulator === "$addToSet" || accumulator === "$push" ? [] : accumulator === "$avg" ? { sum: 0, count: 0 } : 0;
          }
          groups.set(key, initial);
        }
        const group = groups.get(key);
        for (const [field, accumulatorSpec] of Object.entries(spec)) {
          if (field === "_id") continue;
          const [accumulator, operand] = Object.entries(accumulatorSpec)[0];
          const value = evalExpression(doc, operand);
          if (accumulator === "$sum") {
            group[field] += typeof value === "number" ? value : Number(value || 0);
          } else if (accumulator === "$avg") {
            if (typeof value === "number") {
              group[field].sum += value;
              group[field].count += 1;
            }
          } else if (accumulator === "$addToSet") {
            if (value !== undefined && !group[field].some((item) => valuesEqual(item, value))) {
              group[field].push(cloneValue(value));
            }
          } else if (accumulator === "$push") {
            group[field].push(cloneValue(value));
          } else if (accumulator === "$first") {
            if (group[field] === 0) group[field] = cloneValue(value);
          } else if (accumulator === "$max") {
            group[field] = Math.max(group[field] || 0, Number(value || 0));
          } else if (accumulator === "$min") {
            group[field] = group[field] === 0 ? Number(value || 0) : Math.min(group[field], Number(value || 0));
          } else {
            throw new Error(`Unsupported aggregate accumulator: ${accumulator}`);
          }
        }
      }
      docs = [...groups.values()].map((group) => {
        const out = { ...group };
        for (const [field, accumulatorSpec] of Object.entries(spec)) {
          if (field !== "_id" && Object.keys(accumulatorSpec)[0] === "$avg") {
            out[field] = group[field].count ? group[field].sum / group[field].count : null;
          }
        }
        return out;
      });
    } else if (operator === "$project") {
      docs = docs.map((doc) => {
        const out = {};
        if (spec._id !== 0 && doc._id !== undefined) {
          out._id = doc._id;
        }
        for (const [field, projection] of Object.entries(spec)) {
          if (field === "_id") continue;
          if (projection === 1 || projection === true) {
            pickPath(doc, field, out);
          } else if (projection !== 0 && projection !== false) {
            out[field] = evalExpression(doc, projection);
          }
        }
        return out;
      });
    } else if (operator === "$sort") {
      docs = sortRows(docs.map((data) => ({ data })), spec).map((row) => row.data);
    } else if (operator === "$limit") {
      docs = docs.slice(0, Number(spec));
    } else if (operator === "$skip") {
      docs = docs.slice(Number(spec));
    } else if (operator === "$count") {
      docs = [{ [spec]: docs.length }];
    } else {
      throw new Error(`Unsupported aggregate stage: ${operator}`);
    }
  }
  return docs;
}

// ---------------------------------------------------------------------------
// Query (chainable, thenable: sort/skip/limit/select/populate/lean)
// ---------------------------------------------------------------------------

class Query {
  constructor(model, operation, filter) {
    this.model = model;
    this.operation = operation; // "find" | "findOne"
    this.filter = filter || {};
    this.sortSpec = null;
    this.skipCount = 0;
    this.limitCount = null;
    this.selectSpec = null;
    this.populateSpec = [];
    this.leanMode = false;
  }

  sort(spec) {
    this.sortSpec = spec;
    return this;
  }

  skip(count) {
    this.skipCount = Number(count) || 0;
    return this;
  }

  limit(count) {
    this.limitCount = Number(count);
    return this;
  }

  select(spec) {
    this.selectSpec = spec;
    return this;
  }

  populate(pathOrSpec, select) {
    if (typeof pathOrSpec === "string" && select !== undefined) {
      this.populateSpec.push({ path: pathOrSpec, select });
    } else if (Array.isArray(pathOrSpec)) {
      this.populateSpec.push(...pathOrSpec);
    } else {
      this.populateSpec.push(pathOrSpec);
    }
    return this;
  }

  lean() {
    this.leanMode = true;
    return this;
  }

  async exec() {
    const model = this.model;
    let rows = await fetchRows(model, this.filter);
    rows = sortRows(rows, this.sortSpec);
    if (this.operation === "findOne") {
      rows = rows.slice(0, 1);
    } else {
      if (this.skipCount) {
        rows = rows.slice(this.skipCount);
      }
      if (this.limitCount !== null && this.limitCount !== undefined) {
        rows = rows.slice(0, this.limitCount);
      }
    }
    const docs = rows.map((row) => {
      const projected = this.selectSpec ? applySelect(row.data, this.selectSpec) : row.data;
      return new model(projected, {
        isNew: false,
        partial: Boolean(this.selectSpec),
        applyDefaults: !this.selectSpec
      });
    });
    if (this.populateSpec.length) {
      await populateDocs(model, docs, this.populateSpec);
    }
    const result = this.leanMode ? docs.map((doc) => doc.toObject()) : docs;
    return this.operation === "findOne" ? result[0] || null : result;
  }

  then(onFulfilled, onRejected) {
    return this.exec().then(onFulfilled, onRejected);
  }

  catch(onRejected) {
    return this.exec().catch(onRejected);
  }

  finally(onFinally) {
    return this.exec().finally(onFinally);
  }
}

// ---------------------------------------------------------------------------
// Model factory
// ---------------------------------------------------------------------------

async function updateMatching(model, filter, update, { single = false, returnDocument = false, options = {} } = {}) {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    let rows = await fetchRows(model, filter, { client, forUpdate: true });
    if (options.sort) {
      rows = sortRows(rows, options.sort);
    }
    const targets = single ? rows.slice(0, 1) : rows;
    let modifiedCount = 0;
    let before = null;
    let after = null;
    for (const row of targets) {
      const updatedPlain = applyUpdate(row.data, update);
      const doc = new model(updatedPlain, { isNew: false, applyDefaults: true });
      doc.__normalize();
      if (model.schema.options.timestamps) {
        doc.updatedAt = new Date();
      }
      const errors = [];
      validateFields(parseDefinition(model.schema.definition), doc.toObject(), "", errors);
      if (errors.length) {
        const error = new Error(`${model.modelName} validation failed: ${errors.join(" ")}`);
        error.name = "ValidationError";
        throw error;
      }
      await assertUnique(model, doc.toObject(), row.id, client);
      await writeRow(model, doc.toObject(), { client });
      modifiedCount += 1;
      if (!before) {
        before = new model(row.data, { isNew: false, applyDefaults: true });
        after = doc;
        after.__original = toStoredData(after.toObject());
      }
    }
    await client.query("commit");
    if (returnDocument) {
      if (!targets.length) {
        return null;
      }
      return options.new ? after : before;
    }
    return { acknowledged: true, matchedCount: targets.length, modifiedCount, upsertedCount: 0 };
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export function defineModel(modelName, schema, { table }) {
  const tableName = validateTableName(table);
  class Model extends Document {
    constructor(data = {}, options = {}) {
      super(Model, data, options);
    }
  }
  Model.modelName = modelName;
  Model.schema = schema;
  // Bare name, for error messages and diagnostics only. SQL always uses
  // qualifiedTable below; never interpolate Model.table into a query.
  Model.table = tableName;
  // "fixhub"."users" (schema from the pool / DATABASE_SCHEMA, validated).
  // A getter so the name always matches the schema the pool was
  // initialized with, on every pooled connection, with no search_path.
  Object.defineProperty(Model, "qualifiedTable", {
    enumerable: true,
    get: () => qualifiedTable(tableName, getPoolSchema())
  });

  for (const [name, fn] of Object.entries(schema.methods || {})) {
    Model.prototype[name] = fn;
  }

  Model.find = (filter = {}) => new Query(Model, "find", filter);
  Model.findOne = (filter = {}) => new Query(Model, "findOne", filter);
  Model.findById = (id) => new Query(Model, "findOne", { _id: id === null || id === undefined ? null : String(id && id._id !== undefined ? id._id : id) });

  Model.create = async (data) => {
    if (Array.isArray(data)) {
      const docs = [];
      for (const entry of data) {
        docs.push(await Model.create(entry));
      }
      return docs;
    }
    const doc = new Model(data);
    await doc.save();
    return doc;
  };

  Model.insertMany = async (entries) => {
    const docs = [];
    for (const entry of entries || []) {
      const doc = new Model(entry);
      await doc.save();
      docs.push(doc);
    }
    return docs;
  };

  Model.countDocuments = async (filter = {}) => {
    const rows = await fetchRows(Model, filter);
    return rows.length;
  };

  Model.exists = async (filter = {}) => {
    const rows = await fetchRows(Model, filter);
    return rows.length ? { _id: rows[0].id } : null;
  };

  Model.updateOne = (filter, update, options = {}) => updateMatching(Model, filter, update, { single: true, options });
  Model.updateMany = (filter, update, options = {}) => updateMatching(Model, filter, update, { options });
  Model.findOneAndUpdate = (filter, update, options = {}) =>
    updateMatching(Model, filter, update, { single: true, returnDocument: true, options });
  Model.findByIdAndUpdate = (id, update, options = {}) =>
    updateMatching(Model, { _id: String(id && id._id !== undefined ? id._id : id) }, update, {
      single: true,
      returnDocument: true,
      options
    });

  Model.deleteOne = async (filter = {}) => {
    const rows = await fetchRows(Model, filter);
    if (!rows.length) {
      return { acknowledged: true, deletedCount: 0 };
    }
    await getPool().query(`delete from ${Model.qualifiedTable} where id = $1`, [rows[0].id]);
    return { acknowledged: true, deletedCount: 1 };
  };

  Model.deleteMany = async (filter = {}) => {
    const rows = await fetchRows(Model, filter);
    if (!rows.length) {
      return { acknowledged: true, deletedCount: 0 };
    }
    const placeholders = rows.map((_, index) => `$${index + 1}`).join(", ");
    await getPool().query(
      `delete from ${Model.qualifiedTable} where id in (${placeholders})`,
      rows.map((row) => row.id)
    );
    return { acknowledged: true, deletedCount: rows.length };
  };

  Model.findOneAndDelete = async (filter = {}) => {
    const rows = await fetchRows(Model, filter);
    if (!rows.length) {
      return null;
    }
    await getPool().query(`delete from ${Model.qualifiedTable} where id = $1`, [rows[0].id]);
    return new Model(rows[0].data, { isNew: false, applyDefaults: true });
  };

  Model.findByIdAndDelete = (id) => Model.findOneAndDelete({ _id: String(id && id._id !== undefined ? id._id : id) });

  Model.aggregate = (pipeline) => runAggregate(Model, pipeline);

  modelRegistry.set(modelName, Model);
  return Model;
}
