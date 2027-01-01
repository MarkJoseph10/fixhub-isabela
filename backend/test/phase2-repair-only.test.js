// Phase 2 solo repair shop scope tests (MJ decision Dec 30, 2026:
// "Repair only, walang parts shop"). No database or secrets required:
// disabled-route and validation checks run against the Express app
// in-process; DB-backed repair creation is covered by supabase-db tests.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test, { after, before } from "node:test";
import { fileURLToPath } from "node:url";

process.env.NODE_ENV = "test";

const backendDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const repoDir = path.dirname(backendDir);
const read = (relative) => fs.readFileSync(path.join(repoDir, relative), "utf8");

let server;
let base;

before(async () => {
  const { createApp } = await import("../src/app.js");
  const { markRuntimeReady } = await import("../src/services/runtimeState.js");
  markRuntimeReady();
  server = createApp().listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function request(method, route, body) {
  const response = await fetch(`${base}${route}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined || method === "GET" ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // keep null
  }
  return { status: response.status, json, text };
}

test("marketplace, seller, dropshipping, and installment APIs answer 410", async () => {
  const disabled = [
    ["GET", "/products"],
    ["POST", "/products"],
    ["GET", "/orders"],
    ["POST", "/orders"],
    ["GET", "/orders/installments/mine"],
    ["POST", "/payments/intent"],
    ["POST", "/suppliers/import"],
    ["POST", "/suppliers/connect"],
    ["GET", "/reviews/some-product"],
    ["POST", "/analytics/cart-add"],
    ["POST", "/newsletter"],
    ["GET", "/stats"],
    ["GET", "/settings/checkout"],
    ["POST", "/users/seller/apply"],
    ["GET", "/users/seller/dashboard"],
    ["POST", "/users/seller/payout-requests"],
    ["POST", "/users/seller/appeal"],
    ["GET", "/users/seller/applications"],
    ["GET", "/users/wishlist"],
    ["GET", "/repairs/seller/mine"],
    ["PATCH", "/repairs/service-points"],
    ["PATCH", "/repairs/some-id/assign"]
  ];
  for (const [method, route] of disabled) {
    const result = await request(method, route, {});
    assert.equal(result.status, 410, `${method} ${route}: ${result.text}`);
    assert.match(result.json.message, /repair only|solo repair shop/i, route);
  }
});

test("public repair options need no account and carry true scope/pricing/warranty", async () => {
  const result = await request("GET", "/repairs/options");
  assert.equal(result.status, 200, result.text);
  assert.equal(result.json.shop.location, "Aurora, Isabela");
  assert.match(result.json.shop.scopeNote, /Phone parts, laptop parts and upgrades/);
  assert.match(result.json.shop.scopeNote, /desktop computer parts and custom PC builds, plus Windows\/OS and software services/);
  assert.doesNotMatch(result.json.shop.scopeNote, /only|not offered/i);
  assert.match(result.json.shop.pricingNote, /price range after the unit is checked/);
  assert.match(result.json.shop.pricingNote, /final price is confirmed/);
  assert.equal(result.json.shop.warrantyNote, "Warranty details are confirmed before repair.");
  assert.deepEqual(result.json.sellers, []);
  // MJ-approved grouped list: Phone 8, Laptop 8, Computer 5, Software 6.
  // Keys from the first list are kept so saved estimate rates still work.
  assert.deepEqual(
    result.json.services.map((service) => `${service.category}:${service.key}`),
    [
      "phone:lcd", "phone:battery", "phone:phone_charging_port", "phone:buttons",
      "phone:phone_speaker_earpiece", "phone:phone_camera", "phone:phone_back_cover",
      "phone:phone_parts",
      "laptop:laptop_lcd", "laptop:laptop_battery", "laptop:keyboard",
      "laptop:laptop_storage", "laptop:laptop_ram", "laptop:laptop_charging",
      "laptop:laptop_fan_cleaning", "laptop:laptop_parts",
      "computer:computer_parts", "computer:pc_build", "computer:pc_upgrade",
      "computer:pc_cleaning", "computer:checkup",
      "software:software", "software:drivers_software", "software:virus_removal",
      "software:data_backup_transfer", "software:password_account_help",
      "software:software_troubleshooting"
    ]
  );
  for (const label of [
    "Phone LCD / screen replacement", "Any other phone part replacement",
    "Laptop SSD / HDD upgrade or replacement", "Laptop fan cleaning / thermal paste",
    "Any other laptop part replacement", "Any desktop computer part replacement",
    "Custom PC build, part by part", "PC upgrade (RAM / SSD / GPU / PSU)",
    "Windows / OS installation", "Password / account help (your own device)"
  ]) {
    assert.ok(result.json.services.some((service) => service.label === label), label);
  }
  // No invented exact prices or warranty days anywhere in the payload.
  assert.doesNotMatch(JSON.stringify(result.json), /₱\s?\d|\d+\s*days?\s*warranty/i);
});

test("public booking and tracking validate before touching the database", async () => {
  const noName = await request("POST", "/repairs/public", {
    deviceType: "phone",
    issueDescription: "Broken LCD",
    contactNumber: "09171234567"
  });
  assert.equal(noName.status, 400, noName.text);
  assert.match(noName.json.message, /name is required/i);

  const incomplete = await request("POST", "/repairs/public", { name: "Test Customer" });
  assert.equal(incomplete.status, 400, incomplete.text);

  const trackMissing = await request("POST", "/repairs/track", { requestNumber: "RPR-1" });
  assert.equal(trackMissing.status, 400, trackMissing.text);
});

test("public repair status never leaks claim code, contact, or customer data", async () => {
  const { serializePublicRepairStatus, serializeRepairRequest } = await import(
    "../src/controllers/repairController.js"
  );
  const repair = {
    _id: "r1",
    requestNumber: "RPR-20261230-ABC123",
    status: "ready_for_pickup",
    customer: { _id: "cust-a", name: "A", email: "a@example.com" },
    customerName: "Guest Name",
    seller: null,
    contactNumber: "09171234567",
    alternateContact: "09990001111",
    claimOtp: "123456",
    device: { type: "phone", brand: "Infinix", model: "Smart 8", serialNumber: "SN123" },
    issueDescription: "LCD replacement: cracked",
    quote: { status: "approved", laborFee: 300, partsFee: 700, otherFee: 0, approvedAmount: 1000 },
    timeline: [{ status: "pending", label: "Repair booking submitted", message: "", createdAt: new Date() }],
    attachments: {},
    createdAt: new Date(),
    updatedAt: new Date()
  };
  const publicJson = JSON.stringify(serializePublicRepairStatus(repair));
  for (const forbidden of ["123456", "09171234567", "09990001111", "a@example.com", "SN123", "Guest Name"]) {
    assert.equal(publicJson.includes(forbidden), false, forbidden);
  }
  assert.equal(serializePublicRepairStatus(repair).quote.total, 1000);

  // Admin serialization shows the guest name; workflow rights are admin-only.
  const asAdmin = serializeRepairRequest(repair, { _id: "admin-1", role: "admin" });
  assert.equal(asAdmin.customerName, "Guest Name");
  assert.equal(asAdmin.permissions.canManageQuote, false, "quote editing locked at Ready step");
  const asAdminReview = serializeRepairRequest(
    { ...repair, status: "reviewing" },
    { _id: "admin-1", role: "admin" }
  );
  assert.equal(asAdminReview.permissions.canManageQuote, true, "quote editing opens only in Review");
  assert.equal(asAdmin.permissions.canManageServicePoints, false);
  const asSeller = serializeRepairRequest(repair, { _id: "seller-a", role: "seller" });
  assert.equal(asSeller.permissions.canManageQuote, false);
  assert.equal(asSeller.permissions.canManageWorkflowStatus, false);
  assert.equal(asSeller.claim.otp, "");
});

test("repair workflow guards: quote lock, no past slots, customer upload category", () => {
  const controller = read("backend/src/controllers/repairController.js");
  const processService = read("backend/src/services/repairProcessService.js");
  assert.match(processService, /Quote is locked until Accept, Assign, and Diagnosis/);
  assert.match(controller, /Once sent, the quote is locked/);
  assert.match(controller, /Repair slots cannot be in the past/);
  assert.match(controller, /Customers can only upload issue photos or videos/);
  assert.match(controller, /seller: null/);
});

test("settings migration turns shop defaults into repair defaults, custom values stay", async () => {
  const { planStoreSettingsRebrandMigration } = await import(
    "../src/services/storeSettingsService.js"
  );
  const changes = planStoreSettingsRebrandMigration({
    content: {
      announcement: "Affordable gadget deals are live.",
      heroTitle: "FixHub Isabela makes phones, laptops, and trending tech feel reachable.",
      primaryCtaLabel: "Shop gadgets",
      secondaryCtaLabel: "Track an order"
    },
    seo: {
      description: "Shop phones, laptops, gadgets, and installment-ready deals from FixHub Isabela."
    },
    socialLinks: {
      facebook: "https://www.facebook.com/",
      instagram: "https://www.instagram.com/real-page"
    },
    installment: { enabled: true }
  });
  const byPath = Object.fromEntries(changes.map((change) => [change.path, change.to]));
  assert.equal(byPath["content.primaryCtaLabel"], "Book a repair");
  assert.equal(byPath["content.secondaryCtaLabel"], "Track my repair");
  assert.match(byPath["content.heroTitle"], /repair/i);
  assert.match(byPath["seo.description"], /computer services/);
  assert.equal(byPath["socialLinks.facebook"], "");
  assert.equal(byPath["installment.enabled"], false);
  assert.equal("socialLinks.instagram" in byPath, false, "real social URL must stay");

  // Dec 30, 2026 capabilities update: exact previous repair defaults in a
  // stored settings row migrate to the new service copy; custom text stays.
  const serviceChanges = planStoreSettingsRebrandMigration({
    content: {
      announcement: "Cellphone and laptop repair in Aurora, Isabela.",
      heroTitle: "Phone and laptop repair, checked first before you pay.",
      heroDescription:
        "LCD, battery, buttons, keyboard, and software repair. Replacement parts only, no board-level repair. Final price is confirmed after the unit is checked, before any repair starts.",
      featuredEyebrow: "Repair services",
      featuredTitle: "What we repair"
    },
    seo: {
      description:
        "FixHub Isabela - cellphone and laptop repair in Aurora, Isabela. LCD, battery, buttons, keyboard, and software. Replacement parts only."
    }
  });
  const serviceByPath = Object.fromEntries(serviceChanges.map((c) => [c.path, c.to]));
  assert.match(serviceByPath["content.announcement"], /computer services/);
  assert.match(serviceByPath["content.heroTitle"], /computer repair/);
  assert.match(serviceByPath["content.heroDescription"], /custom PC builds part by part/);
  assert.doesNotMatch(serviceByPath["content.heroDescription"], /board-level/);
  assert.equal(serviceByPath["content.featuredEyebrow"], "Services");
  assert.equal(serviceByPath["content.featuredTitle"], "What we do");
  assert.match(serviceByPath["seo.description"], /custom PC builds part by part/);
});

test("frontend routes and nav expose repair only; old shop URLs redirect", () => {
  const app = read("frontend/src/App.jsx");
  for (const forbidden of [
    "SellerApplyPage",
    "SellerDashboardPage",
    "ProductDetailsPage",
    "CheckoutPage",
    "CartPage",
    "InstallmentsPage",
    "DropshippingPage",
    "AdminOrdersPage",
    "ProductsPage"
  ]) {
    assert.equal(app.includes(forbidden), false, forbidden);
  }
  assert.match(app, /path="\/track-repair"/);
  assert.match(app, /path="\/seller\/\*" element=\{redirect\("\/repairs"\)\}/);
  assert.match(app, /path="\/admin" element=\{<LazyBoundary label="Loading admin home\.\.\."><AdminHomePage \/>/);
  assert.match(app, /path="\/admin\/repairs" element=\{<LazyBoundary label="Loading pending bookings\.\.\."><AdminRepairsPage view="list" listView="pending" \/>/);

  for (const file of [
    "frontend/src/components/layout/Navbar.jsx",
    "frontend/src/components/layout/Footer.jsx",
    "frontend/src/components/layout/MobileBottomNav.jsx",
    "frontend/src/components/layout/AdminSidebar.jsx",
    "frontend/src/components/layout/NativeAppHeader.jsx"
  ]) {
    const source = read(file);
    for (const forbidden of ["/cart", "/wishlist", "/become-seller", "/seller", "/orders", "/installments", "/admin/products", "/admin/dropshipping"]) {
      assert.equal(source.includes(`"${forbidden}`), false, `${file} ${forbidden}`);
    }
  }

  const home = read("frontend/src/pages/store/HomePage.jsx");
  assert.match(home, /Aurora, Isabela|location/);
  assert.doesNotMatch(home, /board-level|Replacement parts only/i);
  assert.match(home, /custom PC\s+builds/);
  // Grouped presentation: category sections on home; booking is the
  // 4-page BookingWizard with grouped service chips (audit Jan 1:
  // What is broken? / Photo / Who are you? / Check first, no checkbox).
  assert.match(home, /groupRepairServices/);
  assert.match(home, /BookingWizard/);
  const bookingWizard = read("frontend/src/components/repair/BookingWizard.jsx");
  for (const token of ["What is broken?", "Photo of the problem", "Who are you?", "Check first", "Send booking"]) {
    assert.ok(bookingWizard.includes(token), token);
  }
  assert.doesNotMatch(bookingWizard, /type="checkbox"/);
  for (const file of [
    "frontend/src/pages/store/EstimatePage.jsx",
    "frontend/src/pages/admin/AdminEstimatePage.jsx"
  ]) {
    const source = read(file);
    assert.match(source, /groupRepairServices/, file);
    assert.match(source, /ChoiceCard/, file);
  }
  // Frontend fallback service keys/labels stay in sync with the backend list.
  const fallback = read("frontend/src/utils/repairServices.js");
  for (const label of ["Phone Services", "Laptop Services", "Computer Services", "Software Services"]) {
    assert.match(fallback, new RegExp(label), label);
  }
  for (const key of [
    "lcd", "battery", "phone_charging_port", "buttons", "phone_speaker_earpiece",
    "phone_camera", "phone_back_cover", "phone_parts", "laptop_lcd", "laptop_battery",
    "keyboard", "laptop_storage", "laptop_ram", "laptop_charging",
    "laptop_fan_cleaning", "laptop_parts", "computer_parts", "pc_build", "pc_upgrade",
    "pc_cleaning", "checkup", "software", "drivers_software", "virus_removal",
    "data_backup_transfer", "password_account_help", "software_troubleshooting"
  ]) {
    assert.match(fallback, new RegExp(`key: "${key}"`), key);
  }
  assert.match(home, /Warranty details are confirmed before repair/);
  assert.match(home, /\/repairs\/public/);
  for (const forbidden of [/testimonial/i, /sandbox/i, /sold count/i, /₱\s?\d/]) {
    assert.doesNotMatch(home, forbidden);
  }

  const main = read("frontend/src/main.jsx");
  assert.equal(main.includes("CartProvider"), false);
  assert.equal(main.includes("WishlistProvider"), false);
});
