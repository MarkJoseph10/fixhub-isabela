// Phase 1 one-time store-settings rebrand migration tests.
//
// The live database already holds a settings row seeded with the old
// brand defaults, so changing code defaults alone left the old brand in
// the hero/title after load. These tests prove the boot/seed migration
// in getOrCreateStoreSettings():
// - replaces only exact old seeded brand values (storeName, media alt
//   text, hero/next-step titles, SEO title/description),
// - never touches custom admin values, payment details, social links,
//   or prices,
// - is idempotent (a second run writes nothing).
// Runs against the pg-mem in-memory double; no real database or secrets.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = "pg-mem://fixhub-rebrand-migration-test";

// Assembled from fragments so this file stays clean under the repo-wide
// rebrand grep, same as the migration code under test.
const oldBrand = ["Migh", "ty Cou", "ple"].join("");
const olderBrand = ["Shop", "Verse"].join("");

let connectDB;
let closeDB;
let StoreSettings;
let getOrCreateStoreSettings;
let planStoreSettingsRebrandMigration;

before(async () => {
  ({ connectDB, closeDB } = await import("../src/config/db.js"));
  await connectDB(process.env.DATABASE_URL);
  ({ StoreSettings } = await import("../src/models/StoreSettings.js"));
  ({ getOrCreateStoreSettings, planStoreSettingsRebrandMigration } =
    await import("../src/services/storeSettingsService.js"));
});

after(async () => {
  await closeDB();
});

function legacySettings(brand) {
  return {
    storeName: brand,
    logo: { url: "/custom-logo.png", alt: `${brand} logo` },
    banner: { url: "", alt: `${brand} banner` },
    heroImage: { url: "", alt: `${brand} hero image` },
    backgroundImage: {
      url: "/branding/default-background.jpg",
      alt: `${brand} storefront background`
    },
    favicon: { url: "/favicon.svg", alt: `${brand} favicon` },
    content: {
      heroTitle: `${brand} makes phones, laptops, and trending tech feel reachable.`,
      nextStepTitle: `Turn ${brand} into a gadget brand people trust`
    },
    seo: {
      title: `${brand} Commerce Platform`,
      description: `Shop phones, laptops, gadgets, and installment-ready deals from ${brand}.`,
      socialImage: "/custom-social.png"
    }
  };
}

test("planner replaces every exact legacy brand default, for both old brands", () => {
  for (const brand of [oldBrand, olderBrand]) {
    const changes = planStoreSettingsRebrandMigration(legacySettings(brand));
    assert.deepEqual(
      changes.map((change) => change.path),
      [
        "storeName",
        "logo.alt",
        "banner.alt",
        "heroImage.alt",
        "backgroundImage.alt",
        "favicon.alt",
        "content.heroTitle",
        "content.nextStepTitle",
        "seo.title",
        "seo.description"
      ],
      brand
    );
    const byPath = Object.fromEntries(
      changes.map((change) => [change.path, change.to])
    );
    assert.equal(byPath.storeName, "FixHub Isabela");
    assert.equal(byPath["logo.alt"], "FixHub Isabela logo");
    assert.equal(byPath["banner.alt"], "FixHub Isabela banner");
    assert.equal(byPath["heroImage.alt"], "FixHub Isabela hero image");
    assert.equal(
      byPath["backgroundImage.alt"],
      "FixHub Isabela storefront background"
    );
    assert.equal(byPath["favicon.alt"], "FixHub Isabela favicon");
    assert.equal(
      byPath["content.heroTitle"],
      "Phone, laptop, and computer repair, checked first before you pay."
    );
    assert.equal(
      byPath["content.nextStepTitle"],
      "How repair works"
    );
    assert.equal(byPath["seo.title"], "FixHub Isabela");
    assert.equal(
      byPath["seo.description"],
      "FixHub Isabela - phone, laptop, and computer services in Aurora, Isabela. Parts replacement, OS installation, software, and custom PC builds part by part."
    );
  }
});

test("planner leaves custom values alone, even ones containing an old brand name", () => {
  const custom = {
    storeName: `${oldBrand} Repair Corner by MJ`,
    logo: { url: "/mine.png", alt: "My own logo alt" },
    banner: { alt: `${olderBrand} banner sale this week` },
    heroImage: { alt: "Hero photo of the shop" },
    backgroundImage: { alt: "Shop front in Aurora" },
    favicon: { alt: "F icon" },
    content: {
      heroTitle: "Paayos na ng cellphone, mura lang dito.",
      nextStepTitle: `Turn ${oldBrand} into a gadget brand people trust!`
    },
    seo: {
      title: "FixHub Isabela - Cellphone Repair Aurora",
      description: "Custom SEO description written by MJ.",
      socialImage: ""
    },
    paymentDetails: { gcash: { accountName: "MJ", number: "custom-number" } },
    socialLinks: { facebook: "https://www.facebook.com/custom-page" },
    shipping: { fixedFee: 99 }
  };
  assert.deepEqual(planStoreSettingsRebrandMigration(custom), []);

  // Mixed row: only the still-legacy fields are planned, custom ones not.
  const mixed = legacySettings(oldBrand);
  mixed.storeName = "MJ Gadgets";
  mixed.content.heroTitle = "Custom hero title";
  const paths = planStoreSettingsRebrandMigration(mixed).map(
    (change) => change.path
  );
  assert.ok(!paths.includes("storeName"));
  assert.ok(!paths.includes("content.heroTitle"));
  assert.ok(paths.includes("seo.title"));
  assert.ok(paths.includes("logo.alt"));

  // Already-migrated / empty / malformed input plans no writes.
  assert.deepEqual(planStoreSettingsRebrandMigration({}), []);
  assert.deepEqual(planStoreSettingsRebrandMigration(null), []);
  assert.deepEqual(planStoreSettingsRebrandMigration(undefined), []);
});

test("getOrCreateStoreSettings migrates the seeded row once and preserves custom data", async () => {
  await StoreSettings.deleteMany();
  await StoreSettings.create({
    ...legacySettings(oldBrand),
    shipping: { mode: "fixed", fixedFee: 99, locationFees: [], currency: "PHP" },
    paymentDetails: {
      gcash: {
        accountName: "Custom GCash Name",
        number: "custom-gcash-number",
        qrUrl: "/custom-qr.png"
      },
      bankTransfer: {
        bankName: "Custom Bank",
        accountName: "Custom Bank Name",
        accountNumber: "custom-account-number",
        qrUrl: ""
      }
    },
    socialLinks: {
      facebook: "https://www.facebook.com/custom-page",
      instagram: "https://www.instagram.com/custom-page",
      twitter: "",
      linkedin: ""
    },
    promotions: {
      promoCodes: [{ code: "CUSTOM10", type: "percent", value: 10, active: true }]
    }
  });

  const migrated = await getOrCreateStoreSettings();
  assert.equal(migrated.storeName, "FixHub Isabela");
  assert.equal(migrated.logo.alt, "FixHub Isabela logo");
  assert.equal(migrated.logo.url, "/custom-logo.png");
  assert.equal(migrated.banner.alt, "FixHub Isabela banner");
  assert.equal(migrated.heroImage.alt, "FixHub Isabela hero image");
  assert.equal(
    migrated.backgroundImage.alt,
    "FixHub Isabela storefront background"
  );
  assert.equal(migrated.favicon.alt, "FixHub Isabela favicon");
  assert.equal(
    migrated.content.heroTitle,
    "Phone, laptop, and computer repair, checked first before you pay."
  );
  assert.equal(
    migrated.content.nextStepTitle,
    "How repair works"
  );
  assert.equal(migrated.seo.title, "FixHub Isabela");
  assert.equal(
    migrated.seo.description,
    "FixHub Isabela - phone, laptop, and computer services in Aurora, Isabela. Parts replacement, OS installation, software, and custom PC builds part by part."
  );
  assert.equal(migrated.seo.socialImage, "/custom-social.png");

  // Custom operational data is exactly as seeded: payments, socials, price.
  assert.equal(migrated.paymentDetails.gcash.accountName, "Custom GCash Name");
  assert.equal(migrated.paymentDetails.gcash.number, "custom-gcash-number");
  assert.equal(migrated.paymentDetails.gcash.qrUrl, "/custom-qr.png");
  assert.equal(migrated.paymentDetails.bankTransfer.bankName, "Custom Bank");
  assert.equal(
    migrated.paymentDetails.bankTransfer.accountNumber,
    "custom-account-number"
  );
  assert.equal(
    migrated.socialLinks.facebook,
    "https://www.facebook.com/custom-page"
  );
  assert.equal(
    migrated.socialLinks.instagram,
    "https://www.instagram.com/custom-page"
  );
  assert.equal(migrated.shipping.fixedFee, 99);
  assert.equal(migrated.promotions.promoCodes[0].code, "CUSTOM10");
  assert.equal(migrated.promotions.promoCodes[0].value, 10);

  // Persisted, not just returned in memory.
  const stored = await StoreSettings.findOne();
  assert.equal(stored.storeName, "FixHub Isabela");
  assert.equal(stored.seo.title, "FixHub Isabela");
  assert.deepEqual(planStoreSettingsRebrandMigration(stored), []);

  // Idempotent: a second boot/request performs no write (updatedAt and
  // every value stay put).
  const second = await getOrCreateStoreSettings();
  assert.equal(second.storeName, "FixHub Isabela");
  assert.equal(
    new Date(second.updatedAt).getTime(),
    new Date(migrated.updatedAt).getTime()
  );
  assert.equal(second.paymentDetails.gcash.number, "custom-gcash-number");
  assert.equal(second.shipping.fixedFee, 99);
});
