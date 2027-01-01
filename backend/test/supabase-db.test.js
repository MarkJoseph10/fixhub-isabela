// Supabase Postgres migration tests. No real database or secrets required:
// the model layer runs against pg-mem (in-memory Postgres double) and the
// HTTP core flows run against a spawned backend using the same double.
//   npm test   (from backend/)
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import test, { after, before } from "node:test";
import { fileURLToPath } from "node:url";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = "pg-mem://supabase-db-test";
process.env.JWT_SECRET = "test-secret-for-db-tests-only-0123456789";

const backendDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

let connectDB;
let closeDB;
let User;
let Product;
let Order;
let RepairRequest;
let Conversation;
let Notification;
let Review;

before(async () => {
  ({ connectDB, closeDB } = await import("../src/config/db.js"));
  const { env } = await import("../src/config/env.js");
  await connectDB(env.databaseUrl);
  // Migrations are idempotent: a second run must also succeed.
  const { runMigrations } = await import("../src/db/migrate.js");
  await runMigrations();
  ({ User } = await import("../src/models/User.js"));
  ({ Product } = await import("../src/models/Product.js"));
  ({ Order } = await import("../src/models/Order.js"));
  ({ RepairRequest } = await import("../src/models/RepairRequest.js"));
  ({ Conversation } = await import("../src/models/Conversation.js"));
  ({ Notification } = await import("../src/models/Notification.js"));
  ({ Review } = await import("../src/models/Review.js"));
});

after(async () => {
  await closeDB();
});

const FIXHUB_TABLES = [
  "users",
  "products",
  "orders",
  "repair_requests",
  "conversations",
  "notifications",
  "reviews",
  "store_settings",
  "activity_logs",
  "contact_messages",
  "newsletter_subscribers",
  "parts_inventory",
  "walk_in_queue",
  "repair_estimate_rates"
];

test("schema.sql defines all 14 tables in the fixhub schema only, with RLS and no anon access", () => {
  const sql = fs.readFileSync(path.join(backendDir, "db/schema.sql"), "utf8");
  // Statements only: comments may mention public/other schemas in prose.
  const statements = sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n");

  assert.match(statements, /create schema if not exists fixhub;/);
  for (const table of FIXHUB_TABLES) {
    assert.match(
      statements,
      new RegExp(`create table if not exists fixhub\\.${table} \\(`),
      table
    );
    assert.match(
      statements,
      new RegExp(`alter table fixhub\\.${table} enable row level security;`),
      table
    );
    // No unqualified or other-schema reference to a FixHub table.
    assert.doesNotMatch(
      statements,
      new RegExp(`(?:create table if not exists|alter table) (?!fixhub\\.)${table}\\b`),
      table
    );
  }
  // Every index is created ON a fixhub table (so the index itself also
  // lives in the fixhub schema), and every revoke targets fixhub objects.
  for (const match of statements.matchAll(/create (?:unique )?index if not exists \w+\s+on (\S+)/g)) {
    assert.match(match[1], /^fixhub\./, match[0]);
  }
  assert.doesNotMatch(statements, /\bpublic\.|\bauth\.|\bstorage\.|\brealtime\./);
  assert.match(statements, /data jsonb not null/);
  assert.match(statements, /revoke all on table[\s\S]*from anon;/);
  assert.match(statements, /revoke all on table[\s\S]*from authenticated;/);
  assert.match(statements, /revoke all on table[\s\S]*from public;/);
  assert.match(statements, /revoke all on schema fixhub from anon;/);
  assert.match(statements, /revoke all on schema fixhub from authenticated;/);
  assert.match(statements, /revoke all on schema fixhub from public;/);
  assert.match(statements, /revoke all on all sequences in schema fixhub from anon;/);
  assert.match(
    statements,
    /alter default privileges in schema fixhub revoke all on tables from anon;/
  );
  assert.doesNotMatch(statements, /create policy/i);
  assert.match(statements, /create unique index if not exists users_email_unique\s+on fixhub\.users/);
});

test("migrated tables live in fixhub schema and none exist in public", async () => {
  const { getPool, getPoolSchema } = await import("../src/db/pool.js");
  assert.equal(getPoolSchema(), "fixhub");
  const pool = getPool();
  for (const table of FIXHUB_TABLES) {
    // Qualified name resolves...
    await pool.query(`select id from fixhub.${table} limit 0`);
    // ...while the same table does not exist in public, and the bare
    // (search_path-dependent) name does not resolve either. Model
    // queries in the other tests pass only because they are qualified.
    await assert.rejects(() => pool.query(`select id from public.${table} limit 0`), table);
    await assert.rejects(() => pool.query(`select id from ${table} limit 0`), table);
  }
  // Model layer exposes the qualified name it puts into SQL.
  assert.equal(User.qualifiedTable, '"fixhub"."users"');
  assert.equal(Product.qualifiedTable, '"fixhub"."products"');
});

test("DATABASE_SCHEMA defaults to fixhub, validates identifiers, refuses public", async () => {
  const { validateDatabaseSchema, qualifiedTable } = await import("../src/db/schema.js");
  const { renderSchemaSql } = await import("../src/db/migrate.js");
  assert.equal(validateDatabaseSchema(undefined), "fixhub");
  assert.equal(validateDatabaseSchema(""), "fixhub");
  assert.equal(validateDatabaseSchema("fixhub"), "fixhub");
  assert.equal(validateDatabaseSchema("fixhub_dev2"), "fixhub_dev2");
  assert.equal(qualifiedTable("users"), '"fixhub"."users"');
  for (const bad of [
    "public",
    "auth",
    "information_schema",
    "pg_catalog",
    "FixHub",
    "fixhub; drop table users",
    'fixhub"',
    "fix-hub",
    "9fixhub"
  ]) {
    assert.throws(() => validateDatabaseSchema(bad), /DATABASE_SCHEMA/, bad);
  }
  // Custom schema substitution rewrites only qualified references.
  const sql = fs.readFileSync(path.join(backendDir, "db/schema.sql"), "utf8");
  const rendered = renderSchemaSql(sql, "fixhub_dev2");
  assert.match(rendered, /create schema if not exists fixhub_dev2;/);
  assert.match(rendered, /create table if not exists fixhub_dev2\.users/);
  assert.match(rendered, /revoke all on schema fixhub_dev2 from anon;/);
  assert.doesNotMatch(rendered, /\bfixhub\.|\bschema fixhub\b/);
  assert.equal(renderSchemaSql(sql, "fixhub"), sql);
  assert.throws(() => renderSchemaSql(sql, "public"), /DATABASE_SCHEMA/);

  // env.js refuses a bad DATABASE_SCHEMA at boot, accepts the default.
  const run = (vars) => {
    const env = { ...process.env, ...vars };
    delete env.RENDER;
    delete env.RENDER_EXTERNAL_URL;
    return spawnSync(
      process.execPath,
      ["--input-type=module", "-e", "await import('./src/config/env.js'); console.log('boot-ok');"],
      { cwd: backendDir, env, encoding: "utf8" }
    );
  };
  for (const schema of ["public", "fixhub;drop"]) {
    const result = run({ NODE_ENV: "test", DATABASE_SCHEMA: schema });
    assert.notEqual(result.status, 0, schema);
    assert.match(result.stderr, /DATABASE_SCHEMA/);
  }
  const okEnv = { ...process.env, NODE_ENV: "test" };
  delete okEnv.DATABASE_SCHEMA;
  delete okEnv.RENDER;
  delete okEnv.RENDER_EXTERNAL_URL;
  const ok = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", "await import('./src/config/env.js'); console.log('boot-ok');"],
    { cwd: backendDir, env: okEnv, encoding: "utf8" }
  );
  assert.equal(ok.status, 0, ok.stderr);
});

test("backend SQL never relies on search_path", () => {
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".js")) {
        const text = fs.readFileSync(full, "utf8");
        // Comments explain why search_path is avoided; code must not set it.
        const code = text
          .split("\n")
          .filter((line) => !line.trimStart().startsWith("//"))
          .join("\n");
        assert.doesNotMatch(code, /search_path/i, full);
        assert.doesNotMatch(
          code,
          /(?:from|into|update) \$\{(?:model\.table|table|this\.__model\.table)\}/,
          full
        );
      }
    }
  };
  walk(path.join(backendDir, "src"));
});

test("mongoose and MONGO_URI are gone from backend code and package.json", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(backendDir, "package.json"), "utf8"));
  assert.equal(pkg.dependencies.mongoose, undefined);
  assert.ok(pkg.dependencies.pg, "pg dependency present");
  const scanDirs = ["src", "scripts"];
  for (const dir of scanDirs) {
    const walk = (current) => {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".js")) {
          const text = fs.readFileSync(full, "utf8");
          assert.doesNotMatch(text, /from "mongoose"|MONGO_URI|mongoUri/, full);
        }
      }
    };
    walk(path.join(backendDir, dir));
  }
});

test("production refuses missing, localhost, and in-memory DATABASE_URL", () => {
  const run = (vars) => {
    const env = { ...process.env, ...vars };
    delete env.RENDER;
    delete env.RENDER_EXTERNAL_URL;
    return spawnSync(
      process.execPath,
      ["--input-type=module", "-e", "await import('./src/config/env.js'); console.log('boot-ok');"],
      { cwd: backendDir, env, encoding: "utf8" }
    );
  };
  const secret = "a-long-random-production-secret-0123456789";
  for (const databaseUrl of ["", "postgres://postgres:postgres@127.0.0.1:5432/fixhub", "pg-mem://nope"]) {
    const result = run({ NODE_ENV: "production", JWT_SECRET: secret, DATABASE_URL: databaseUrl });
    assert.notEqual(result.status, 0, databaseUrl);
    assert.match(result.stderr, /DATABASE_URL/);
  }
  const ok = run({
    NODE_ENV: "production",
    JWT_SECRET: secret,
    DATABASE_URL: "postgresql://postgres.example:placeholder@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres"
  });
  assert.equal(ok.status, 0, ok.stderr);
});

test("user create hashes password, lowercases email, enforces unique email", async () => {
  const user = await User.create({
    name: "DB Test User",
    email: "DbUser@Example.com",
    password: "Secret123",
    role: "customer"
  });
  assert.match(user._id, /^[0-9a-f]{24}$/);
  assert.equal(user.email, "dbuser@example.com");
  assert.notEqual(user.password, "Secret123");
  assert.equal(await user.comparePassword("Secret123"), true);
  assert.equal(await user.comparePassword("wrong"), false);
  assert.equal(JSON.stringify(user).includes("password"), false);
  assert.ok(user.createdAt instanceof Date);
  assert.equal(user.sellerProfile.commissionRate, 10);
  assert.deepEqual(user.wishlist, []);

  await assert.rejects(
    () => User.create({ name: "Dup", email: "DBUSER@example.com", password: "Secret123" }),
    (error) => error.code === 11000
  );
});

test("select(-password) document save does not erase the stored password", async () => {
  const projected = await User.findOne({ email: "dbuser@example.com" }).select("-password");
  assert.equal(projected.password, undefined);
  projected.phone = "09171234567";
  await projected.save();
  const reloaded = await User.findOne({ email: "dbuser@example.com" });
  assert.equal(reloaded.phone, "09171234567");
  assert.equal(await reloaded.comparePassword("Secret123"), true);
});

test("product/order/repair create with hooks, populate, filters, aggregates", async () => {
  const admin = await User.create({
    name: "DB Admin",
    email: "dbadmin@example.com",
    password: "Secret123",
    role: "admin"
  });
  const customer = await User.findOne({ email: "dbuser@example.com" });

  const product = await Product.create({
    name: "LCD Replacement",
    slug: "lcd-replacement",
    shortDescription: "Screen",
    description: "Screen replacement part",
    category: "Parts",
    price: 1500,
    stock: 5,
    tags: ["#lcd", "#screen"],
    owner: admin._id
  });
  const bumped = await Product.findOneAndUpdate(
    { slug: "lcd-replacement", approvalStatus: { $in: ["approved", null] } },
    { $inc: { viewsCount: 1 } },
    { new: true }
  );
  assert.equal(bumped.viewsCount, 1);

  const searched = await Product.find({
    $or: [{ name: { $regex: "lcd", $options: "i" } }, { tags: { $regex: "screen", $options: "i" } }]
  }).sort({ createdAt: -1 });
  assert.equal(searched.length, 1);

  const order = await Order.create({
    user: customer._id,
    items: [{ product: product._id, name: product.name, price: 1500, quantity: 2, sellerId: admin._id }],
    shippingAddress: { fullName: "DB Test User", city: "Aurora", province: "Isabela" },
    pricing: { subtotal: 3000, total: 3000 },
    payment: { method: "cod", status: "pending" }
  });
  assert.match(order.orderNumber, /^MC-\d{8}-[0-9A-F]{12}$/);
  assert.equal((await Order.find({ "items.sellerId": admin._id })).length, 1);
  const populatedOrder = await Order.findById(order._id).populate("user", "name email");
  assert.equal(populatedOrder.user.email, "dbuser@example.com");
  assert.equal(populatedOrder.user.password, undefined);

  const sales = await Order.aggregate([
    { $match: { createdAt: { $gte: new Date(Date.now() - 60000) } } },
    { $unwind: "$items" },
    { $match: { "items.product": { $in: [product._id] } } },
    { $group: { _id: "$items.product", quantity: { $sum: "$items.quantity" } } }
  ]);
  assert.deepEqual(sales, [{ _id: product._id, quantity: 2 }]);

  const repair = await RepairRequest.create({
    customer: customer._id,
    contactNumber: "09171234567",
    device: { type: "phone", brand: "Infinix", model: "Smart 8" },
    issueDescription: "Broken LCD"
  });
  assert.match(repair.requestNumber, /^RPR-\d{8}-[0-9A-F]{12}$/);
  repair.timeline.push({
    status: "pending",
    label: "Submitted",
    actorUser: customer._id,
    actorRole: "customer"
  });
  await repair.save();
  await repair.populate([
    { path: "customer", select: "name email" },
    { path: "timeline.actorUser", select: "name email role" }
  ]);
  assert.equal(repair.customer.name, "DB Test User");
  assert.equal(repair.timeline[0].actorUser.email, "dbuser@example.com");
  assert.match(repair.timeline[0]._id, /^[0-9a-f]{24}$/);

  // Saving a populated document must store ids again, not embedded users.
  repair.status = "reviewing";
  await repair.save();
  const reloadedRepair = await RepairRequest.findById(repair._id);
  assert.equal(reloadedRepair.status, "reviewing");
  assert.equal(reloadedRepair.customer, customer._id);

  await Review.create({ product: product._id, user: customer._id, rating: 5, comment: "Good" });
  const reviewStats = await Review.aggregate([
    { $match: { product: product._id } },
    { $group: { _id: "$product", averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 } } }
  ]);
  assert.equal(reviewStats[0].averageRating, 5);
  assert.equal(reviewStats[0].reviewCount, 1);
});

test("conversation messages, $elemMatch/$exists filters, update operators", async () => {
  const customer = await User.findOne({ email: "dbuser@example.com" });
  const repair = await RepairRequest.findOne({ customer: customer._id });
  const conversation = await Conversation.create({
    contextType: "repair",
    repairRequest: repair._id,
    customer: customer._id,
    subject: `Repair ${repair.requestNumber}`
  });
  conversation.messages.push({ sender: customer._id, senderRole: "customer", text: "Hello" });
  conversation.unread.admin = 1;
  conversation.moderation.reports.push({
    reporter: customer._id,
    reporterRole: "customer",
    reason: "test"
  });
  await conversation.save();

  const withMessages = await Conversation.find({ "messages.0": { $exists: true } });
  assert.equal(withMessages.length, 1);
  const reported = await Conversation.find({ "moderation.reports": { $elemMatch: { resolvedAt: null } } });
  assert.equal(reported.length, 1);

  const loaded = await Conversation.findById(conversation._id).populate({
    path: "repairRequest",
    select: "requestNumber status customer",
    populate: { path: "customer", select: "name email" }
  });
  assert.equal(loaded.messages[0].text, "Hello");
  assert.equal(loaded.repairRequest.customer.email, "dbuser@example.com");

  await Notification.insertMany([
    { recipientUser: customer._id, type: "test", title: "One", message: "First" },
    { recipientUser: customer._id, type: "test", title: "Two", message: "Second" }
  ]);
  const marked = await Notification.updateMany(
    { recipientUser: customer._id, readAt: null },
    { $set: { readAt: new Date() } }
  );
  assert.equal(marked.modifiedCount, 2);
  assert.equal(await Notification.countDocuments({ recipientUser: customer._id }), 2);

  await User.updateOne({ _id: customer._id }, { $set: { "presence.lastActiveAt": new Date() } });
  const touched = await User.findById(customer._id).select("presence.lastActiveAt");
  assert.ok(touched.presence.lastActiveAt instanceof Date);

  customer.pushTokens.push({ token: "token-a", deviceId: "device-a" });
  await customer.save();
  await User.updateMany(
    { _id: customer._id },
    { $pull: { pushTokens: { token: { $in: ["token-a"] } } } }
  );
  const afterPull = await User.findById(customer._id);
  assert.deepEqual(afterPull.pushTokens, []);
});

test("validation rejects missing required fields and bad enum values", async () => {
  await assert.rejects(() => Product.create({ name: "Incomplete" }), /validation failed/);
  await assert.rejects(
    () => User.create({ name: "Bad Role", email: "badrole@example.com", role: "superuser" }),
    /not a valid enum value/
  );
});

// ---------------------------------------------------------------------------
// HTTP core flows against a spawned backend (in-memory Postgres double)
// ---------------------------------------------------------------------------

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

test("HTTP core flows: settings, register/login, repair, chat; shop disabled (Phase 2)", async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}/api`;
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: backendDir,
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      DATABASE_URL: "pg-mem://http-core-flows",
      JWT_SECRET: "test-secret-for-http-flows-0123456789",
      CLIENT_URL: "http://localhost:5173",
      ADMIN_NAME: "Flow Admin",
      ADMIN_EMAIL: "flow-admin@example.com",
      ADMIN_PASSWORD: "AdminPass123",
      SEED_SAMPLE_DATA: ""
    },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let childLog = "";
  child.stdout.on("data", (chunk) => { childLog += chunk; });
  child.stderr.on("data", (chunk) => { childLog += chunk; });

  const request = async (method, route, { token, body } = {}) => {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await response.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* keep null */ }
    return { status: response.status, json, text };
  };

  try {
    // Boot: health flips to ok only after DB connect + migrations + seed.
    let healthy = false;
    for (let attempt = 0; attempt < 60 && !healthy; attempt += 1) {
      try {
        const health = await request("GET", "/health");
        healthy = health.json?.status === "ok";
      } catch { /* not listening yet */ }
      if (!healthy) await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert.equal(healthy, true, `backend did not become ready:\n${childLog}`);

    const publicSettings = await request("GET", "/settings/public");
    assert.equal(publicSettings.status, 200, publicSettings.text);
    assert.ok(publicSettings.json.storeName);
    // Public settings must not carry usable promo codes (Phase 0 rule).
    assert.deepEqual(publicSettings.json.promotions?.promoCodes ?? [], []);

    const registered = await request("POST", "/auth/register", {
      body: {
        firstName: "Flow",
        lastName: "Customer",
        contact: "flow-customer@example.com",
        password: "Customer123",
        birthDate: "2000-01-15",
        gender: "prefer_not_to_say"
      }
    });
    assert.equal(registered.status, 201, registered.text);
    assert.ok(registered.json.token);
    const customerToken = registered.json.token;

    const login = await request("POST", "/auth/login", {
      body: { email: "flow-customer@example.com", password: "Customer123" }
    });
    assert.equal(login.status, 200, login.text);

    const adminLogin = await request("POST", "/auth/login", {
      body: { email: "flow-admin@example.com", password: "AdminPass123" }
    });
    assert.equal(adminLogin.status, 200, adminLogin.text);
    assert.equal(adminLogin.json.user.role, "admin");
    const adminToken = adminLogin.json.token;

    // Login failure path: wrong admin password is a clean 401 with a
    // clear English message, never a hang or a 500.
    const wrongAdminLogin = await request("POST", "/auth/login", {
      body: { email: "flow-admin@example.com", password: "WrongPass123" }
    });
    assert.equal(wrongAdminLogin.status, 401, wrongAdminLogin.text);
    assert.match(wrongAdminLogin.json.message, /Invalid email\/mobile number or password/);

    const adminSettings = await request("GET", "/settings", { token: adminToken });
    assert.equal(adminSettings.status, 200, adminSettings.text);

    // Phase 2 repair-only: creating shop products is disabled.
    const product = await request("POST", "/products", {
      token: adminToken,
      body: { name: "Flow LCD", price: 1500, stock: 3 }
    });
    assert.equal(product.status, 410, product.text);

    const repair = await request("POST", "/repairs", {
      token: customerToken,
      body: {
        deviceType: "phone",
        brand: "Infinix",
        model: "Smart 8",
        issueDescription: "Broken LCD",
        contactNumber: "09171234567"
      }
    });
    assert.equal(repair.status, 201, repair.text);
    const repairId = repair.json.repairRequest?._id || repair.json.repairRequest?.id;
    assert.ok(repairId, repair.text);
    assert.match(repair.json.repairRequest.requestNumber, /^RPR-/);

    // Phase 2 guest flow: book without an account, track with request
    // number + contact number, admin sees the guest name/contact.
    const guestRepair = await request("POST", "/repairs/public", {
      body: {
        name: "Guest Customer",
        deviceType: "laptop",
        brand: "Asus",
        model: "Vivobook",
        serviceLabel: "Laptop keyboard replacement",
        issueDescription: "Several keys not working",
        contactNumber: "09998887777"
      }
    });
    assert.equal(guestRepair.status, 201, guestRepair.text);
    assert.match(guestRepair.json.requestNumber, /^RPR-/);
    assert.equal(JSON.stringify(guestRepair.json).includes("09998887777"), false);

    const tracked = await request("POST", "/repairs/track", {
      body: { requestNumber: guestRepair.json.requestNumber, contactNumber: "0999 888 7777" }
    });
    assert.equal(tracked.status, 200, tracked.text);
    assert.equal(tracked.json.repairRequest.status, "pending");
    assert.equal(JSON.stringify(tracked.json).includes("09998887777"), false);

    const wrongTrack = await request("POST", "/repairs/track", {
      body: { requestNumber: guestRepair.json.requestNumber, contactNumber: "09170000000" }
    });
    assert.equal(wrongTrack.status, 404, wrongTrack.text);

    const adminRepairs = await request("GET", "/repairs", { token: adminToken });
    assert.equal(adminRepairs.status, 200, adminRepairs.text);
    const guestInAdmin = adminRepairs.json.repairRequests.find(
      (item) => item.requestNumber === guestRepair.json.requestNumber
    );
    assert.ok(guestInAdmin, "guest repair must appear in admin list");
    assert.equal(guestInAdmin.customerName, "Guest Customer");
    assert.equal(guestInAdmin.contactNumber, "09998887777");
    assert.equal(guestInAdmin.seller, null);

    const myRepairs = await request("GET", "/repairs/mine", { token: customerToken });
    assert.equal(myRepairs.status, 200, myRepairs.text);
    assert.equal(JSON.stringify(myRepairs.json).includes(repairId), true);

    const statusUpdate = await request("PATCH", `/repairs/${repairId}/status`, {
      token: adminToken,
      body: { status: "reviewing", note: "Checking the unit", summary: "Accept booking", confirmIrreversible: true }
    });
    assert.equal(statusUpdate.status, 200, statusUpdate.text);
    assert.equal(statusUpdate.json.repairRequest.status, "reviewing");

    const order = await request("POST", "/orders", {
      token: customerToken,
      body: { items: [], paymentMethod: "cod" }
    });
    assert.equal(order.status, 410, order.text);

    const conversation = await request("POST", "/conversations", {
      token: customerToken,
      body: { repairRequestId: repairId }
    });
    assert.equal(conversation.status, 200, conversation.text);
    const conversationId = conversation.json.conversation?._id || conversation.json.conversation?.id;
    assert.ok(conversationId, conversation.text);

    const message = await request("POST", `/conversations/${conversationId}/messages`, {
      token: customerToken,
      body: { message: "Hello, how is my repair going?" }
    });
    assert.equal(message.status, 201, message.text);
    assert.equal(JSON.stringify(message.json).includes("Hello, how is my repair going?"), true);

    // Read sweep: list/detail endpoints that populate, select, sort, and
    // aggregate must all answer on the new database layer.
    const reads = [
      ["GET", "/repairs", adminToken],
      ["GET", `/repairs/${repairId}`, customerToken],
      ["GET", "/conversations", customerToken],
      ["GET", `/conversations/${conversationId}`, customerToken],
      ["GET", "/notifications", customerToken],
      ["GET", "/users", adminToken],
      ["GET", "/users/me/profile", customerToken],
      ["GET", "/activity-logs", adminToken]
    ];
    // Phase 2: marketplace reads are gone for everyone, admin included.
    for (const route of ["/products", "/orders", "/orders/mine", "/stats", "/settings/checkout", "/users/seller/dashboard", "/users/wishlist", "/suppliers/import"]) {
      const result = await request("GET", route, { token: adminToken });
      assert.equal(result.status, 410, `${route}: ${result.text}`);
    }
    for (const [method, route, token] of reads) {
      const result = await request(method, route, { token });
      assert.equal(result.status, 200, `${route}: ${result.text}`);
      assert.equal(JSON.stringify(result.json).includes("password"), false, route);
    }
  } finally {
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      child.once("exit", resolve);
      setTimeout(() => { child.kill("SIGKILL"); resolve(); }, 3000);
    });
  }
});
