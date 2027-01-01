// Phase 0 security regression tests. No database or secrets required:
//   npm test   (from backend/)
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const backendDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const repoDir = path.dirname(backendDir);

function importEnvWith(vars) {
  const env = { ...process.env, ...vars };
  delete env.RENDER;
  delete env.RENDER_EXTERNAL_URL;
  if (vars.RENDER) env.RENDER = vars.RENDER;
  return spawnSync(
    process.execPath,
    ["--input-type=module", "-e", "await import('./src/config/env.js'); console.log('boot-ok');"],
    { cwd: backendDir, env, encoding: "utf8" }
  );
}

test("production without JWT_SECRET/DATABASE_URL refuses to boot", () => {
  const result = importEnvWith({ NODE_ENV: "production", JWT_SECRET: "", DATABASE_URL: "" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /JWT_SECRET/);
});

test("production with localhost DATABASE_URL refuses to boot", () => {
  const result = importEnvWith({
    NODE_ENV: "production",
    JWT_SECRET: "x".repeat(40),
    DATABASE_URL: "postgres://postgres:postgres@127.0.0.1:5432/fixhub"
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /DATABASE_URL/);
});

test("deployed host without NODE_ENV=production refuses to boot", () => {
  const result = importEnvWith({ NODE_ENV: "development", RENDER: "true" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /NODE_ENV/);
});

test("production with proper env boots; dev has no known fallback secret", async () => {
  const result = importEnvWith({
    NODE_ENV: "production",
    JWT_SECRET: "x".repeat(40),
    DATABASE_URL: "postgresql://postgres.example:placeholder@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres"
  });
  assert.equal(result.status, 0, result.stderr);
  const { env } = await import("../src/config/env.js");
  assert.notEqual(env.jwtSecret, "development-secret");
  assert.ok(env.jwtSecret.length >= 32);
  assert.equal(env.seedSampleData, false);
});

test("no sample admin in code or README", () => {
  assert.equal(fs.existsSync(path.join(backendDir, "src/data/sampleUsers.js")), false);
  const seedService = fs.readFileSync(path.join(backendDir, "src/services/seedService.js"), "utf8");
  assert.match(seedService, /ADMIN_EMAIL|adminEmail/);
  assert.doesNotMatch(seedService, /sampleUsers/);
  assert.match(seedService, /seedSampleData/);
  const readme = fs.readFileSync(path.join(repoDir, "README.md"), "utf8");
  assert.doesNotMatch(readme, /Seeded demo accounts/);
  const seed = fs.readFileSync(path.join(backendDir, "src/data/seed.js"), "utf8");
  assert.match(seed, /isProduction/);
  assert.match(seed, /SEED_CONFIRM/);
});

test("conversation open filter scopes seller and customer to themselves (C3)", async () => {
  const { buildOpenConversationFilter } = await import("../src/controllers/conversationController.js");
  const sellerFilter = buildOpenConversationFilter({
    productId: "p1",
    user: { _id: "seller-a", role: "seller" }
  });
  assert.equal(String(sellerFilter.seller), "seller-a");
  const customerFilter = buildOpenConversationFilter({
    productId: "p1",
    user: { _id: "cust-a", role: "customer" }
  });
  assert.equal(String(customerFilter.customer), "cust-a");
});

test("repair sellerId override is admin-only (C4)", async () => {
  const { buildRepairAccessFilter } = await import("../src/controllers/repairController.js");
  const sellerFilter = buildRepairAccessFilter(
    { _id: "seller-a", role: "seller" },
    { sellerId: "seller-b" }
  );
  assert.equal(String(sellerFilter.seller), "seller-a");
  const adminFilter = buildRepairAccessFilter(
    { _id: "admin-1", role: "admin" },
    { sellerId: "seller-b" }
  );
  assert.equal(String(adminFilter.seller), "seller-b");
});

test("claim OTP is only serialized to the customer owner", async () => {
  const { serializeRepairRequest } = await import("../src/controllers/repairController.js");
  const repair = {
    _id: "r1",
    customer: { _id: "cust-a", name: "A" },
    seller: { _id: "seller-a", name: "S" },
    status: "ready_for_pickup",
    claimOtp: "123456",
    quote: { paymentStatus: "paid" },
    device: {},
    attachments: {}
  };
  const asSeller = serializeRepairRequest(repair, { _id: "seller-a", role: "seller" });
  assert.equal(asSeller.claim.otp, "");
  assert.equal(asSeller.claim.hasOtp, true);
  const asCustomer = serializeRepairRequest(repair, { _id: "cust-a", role: "customer" });
  assert.equal(asCustomer.claim.otp, "123456");
  const asOtherCustomer = serializeRepairRequest(repair, { _id: "cust-b", role: "customer" });
  assert.equal(asOtherCustomer.claim.otp, "");
  const beforePayment = serializeRepairRequest(
    { ...repair, quote: { paymentStatus: "unpaid" } },
    { _id: "cust-a", role: "customer" }
  );
  assert.equal(beforePayment.claim.otp, "", "claim code locked until payment is paid or waived");
});

test("user serialization strips password/reset/push/payout fields", async () => {
  const { sanitizeUserForResponse } = await import("../src/utils/sanitizeUser.js");
  const clean = sanitizeUserForResponse({
    name: "Test",
    password: "hash",
    passwordResetToken: "hash2",
    pushTokens: [{ token: "t" }],
    sellerProfile: { storeName: "S", payoutDetails: { gcashNumber: "09" } },
    sellerApplication: { businessName: "B", gcashNumber: "09", bankAccountNumber: "1" }
  });
  const json = JSON.stringify(clean);
  for (const forbidden of ["password", "passwordResetToken", "pushTokens", "payoutDetails", "gcashNumber", "bankAccountNumber"]) {
    assert.equal(json.includes(forbidden), false, forbidden);
  }

  const { User } = await import("../src/models/User.js");
  const doc = new User({
    name: "Doc Test",
    email: "doc@example.com",
    password: "hash",
    passwordResetToken: "hash2",
    pushTokens: [{ token: "t" }]
  });
  doc.sellerProfile.payoutDetails.gcashNumber = "09";
  const docJson = JSON.stringify(doc);
  for (const forbidden of ["password", "passwordResetToken", "pushTokens", "payoutDetails", "gcashNumber"]) {
    assert.equal(docJson.includes(forbidden), false, `doc ${forbidden}`);
  }
});

test("public settings hide promo codes and payment account details", async () => {
  const { serializePublicStoreSettings, serializeStoreSettings } = await import(
    "../src/services/storeSettingsService.js"
  );
  const settings = {
    _id: "s1",
    storeName: "Test",
    paymentDetails: {
      gcash: { accountName: "Secret Name", number: "0917", qrUrl: "" },
      bankTransfer: { bankName: "B", accountName: "Secret Name", accountNumber: "123", qrUrl: "" },
      proofOfPaymentRequired: { gcash: true }
    },
    promotions: {
      promoCodes: [{ code: "SECRET10", type: "percent", value: 10, active: true }]
    }
  };
  const publicJson = JSON.stringify(serializePublicStoreSettings(settings));
  for (const forbidden of ["SECRET10", "Secret Name", "0917", '"123"']) {
    assert.equal(publicJson.includes(forbidden), false, forbidden);
  }
  const adminJson = JSON.stringify(serializeStoreSettings(settings));
  assert.equal(adminJson.includes("SECRET10"), true);
});

test("password reset link is never returned or rendered", () => {
  const auth = fs.readFileSync(path.join(backendDir, "src/controllers/authController.js"), "utf8");
  // resetLink may only appear inside the email body, never in a response
  assert.doesNotMatch(auth, /res\.json\([^)]*resetLink/);
  assert.doesNotMatch(auth, /Use the reset link below/);
  const authPage = fs.readFileSync(path.join(repoDir, "frontend/src/pages/store/AuthPage.jsx"), "utf8");
  assert.doesNotMatch(authPage, /resetLink/);
});

test("order receipt escapes shipping address fields", () => {
  const receipt = fs.readFileSync(path.join(repoDir, "frontend/src/utils/receipt.js"), "utf8");
  assert.match(receipt, /\.map\(\(line\) => escapeHtml\(line\)\)/);
});

test("rate limit cannot be bypassed with a fake X-Forwarded-For", async () => {
  const { createRateLimiter } = await import("../src/middleware/rateLimit.js");
  const limiter = createRateLimiter({ windowMs: 60000, maxAttempts: 2 });
  const run = (headers) =>
    new Promise((resolve) => {
      const req = { ip: "203.0.113.10", headers, body: { email: "a@example.com" }, socket: {} };
      limiter(req, {}, (error) => resolve(error ? error.statusCode : 200));
    });
  assert.equal(await run({ "x-forwarded-for": "1.1.1.1" }), 200);
  assert.equal(await run({ "x-forwarded-for": "2.2.2.2" }), 200);
  assert.equal(await run({ "x-forwarded-for": "3.3.3.3" }), 429);
});

test("JWT is not accepted from the URL; realtime ticket is one-time", async () => {
  const auth = fs.readFileSync(path.join(backendDir, "src/middleware/auth.js"), "utf8");
  assert.doesNotMatch(auth, /req\.query\?\.token/);
  const client = fs.readFileSync(path.join(repoDir, "frontend/src/services/realtimeClient.js"), "utf8");
  assert.doesNotMatch(client, /searchParams\.set\("token"/);
  assert.match(client, /searchParams\.set\("ticket"/);

  const { issueRealtimeTicket, consumeRealtimeTicket } = await import(
    "../src/services/realtimeService.js"
  );
  const { ticket } = issueRealtimeTicket({ userId: "u1", role: "customer" });
  assert.deepEqual(consumeRealtimeTicket(ticket), { userId: "u1", role: "customer" });
  assert.equal(consumeRealtimeTicket(ticket), null, "ticket must be one-time");
  assert.equal(consumeRealtimeTicket("bogus"), null);
});

test("order access requires the authenticated owner, not email knowledge", async () => {
  const { canAccessOrder, serializeOrder } = await import("../src/controllers/orderController.js");
  const order = {
    user: "owner-1",
    shippingAddress: { email: "owner@example.com" },
    items: [{ name: "X", price: 100, quantity: 1, costPrice: 50, commissionRate: 10 }],
    payment: { method: "gcash", status: "pending", clientSecret: "secret", transactionId: "tx" },
    pricing: { total: 100 }
  };
  assert.equal(canAccessOrder(order, { query: { email: "owner@example.com" }, body: {} }), false);
  assert.equal(canAccessOrder(order, { user: { _id: "owner-1", role: "customer" } }), true);
  assert.equal(canAccessOrder(order, { user: { _id: "other", role: "customer" } }), false);
  assert.equal(canAccessOrder(order, { user: { _id: "a", role: "admin" } }), true);

  const asCustomer = serializeOrder(structuredClone(order), null, "customer");
  assert.equal("costPrice" in asCustomer.items[0], false);
  assert.equal("commissionRate" in asCustomer.items[0], false);
  assert.equal("clientSecret" in asCustomer.payment, false);
});

test("upload magic-byte validation blocks SVG and renamed scripts", async () => {
  const { detectFileType } = await import("../src/utils/fileType.js");
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
  assert.deepEqual(detectFileType(jpeg), { kind: "image", mimeType: "image/jpeg" });
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(detectFileType(png).mimeType, "image/png");
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  assert.equal(detectFileType(svg), null);
  const script = Buffer.from("#!/bin/sh\necho hi");
  assert.equal(detectFileType(script), null);
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom")]);
  assert.deepEqual(detectFileType(mp4), { kind: "video", mimeType: "video/mp4" });

  const multer = fs.readFileSync(path.join(backendDir, "src/config/multer.js"), "utf8");
  assert.doesNotMatch(multer, /svg/);
  assert.match(multer, /files: 4/);
});
