// Phase 1+5 settings/trust/security trim tests.
// Public settings are an allowlist: no marketplace config, no promo
// codes, GCash only when set + showGcashPublicly, blank shop contact
// fields omitted. Planner fills the real Facebook Page URL only for
// blank/legacy values on a default-named row.
import assert from "node:assert/strict";
import test from "node:test";

const {
  FIXHUB_FACEBOOK_URL,
  planStoreSettingsRebrandMigration,
  serializePublicStoreSettings,
  serializeStoreSettings
} = await import("../src/services/storeSettingsService.js");

function fullSettings(overrides = {}) {
  return {
    _id: "s1",
    storeName: "FixHub Isabela",
    shipping: { mode: "fixed", fixedFee: 180, locationFees: [], currency: "PHP" },
    paymentOptions: { gcash: true, cod: true },
    paymentDetails: {
      gcash: { accountName: "Secret GCash Name", number: "09170000000", qrUrl: "" },
      bankTransfer: { bankName: "B", accountName: "Secret Bank Name", accountNumber: "12345", qrUrl: "" },
      proofOfPaymentRequired: { gcash: true }
    },
    orderRules: { autoCancelUnpaidHours: 24, refundWindowDays: 7 },
    promotions: {
      bundle: { enabled: true },
      promoCodes: [{ code: "SECRET10", type: "percent", value: 10, active: true }]
    },
    policyLinks: {
      privacyPolicyUrl: "/privacy-policy",
      shippingPolicyUrl: "/shipping-policy",
      returnPolicyUrl: "/return-policy",
      installmentTermsUrl: "/installments"
    },
    notifications: { orderPlaced: true },
    metrics: { cartAdds: 99, lowStockThreshold: 5 },
    installment: { enabled: true, paymentCount: 8 },
    socialLinks: { facebook: FIXHUB_FACEBOOK_URL },
    ...overrides
  };
}

test("public serializer trims all marketplace/internal config", () => {
  const pub = serializePublicStoreSettings(fullSettings());
  for (const key of [
    "shipping",
    "paymentOptions",
    "paymentDetails",
    "orderRules",
    "promotions",
    "policyLinks",
    "notifications",
    "metrics",
    "installment"
  ]) {
    assert.equal(key in pub, false, key);
  }
  const json = JSON.stringify(pub);
  for (const forbidden of [
    "SECRET10",
    "Secret GCash Name",
    "09170000000",
    "Secret Bank Name",
    "12345",
    "/shipping-policy",
    "/return-policy",
    "/installments",
    "180"
  ]) {
    assert.equal(json.includes(forbidden), false, forbidden);
  }
  // Fields routed public pages actually read are kept.
  for (const key of ["storeName", "logo", "content", "seo", "socialLinks", "mobileApp", "shop"]) {
    assert.ok(key in pub, key);
  }
  assert.equal(pub.socialLinks.facebook, FIXHUB_FACEBOOK_URL);
});

test("public shop hides unset contact/GCash and shows set contact", () => {
  const unset = serializePublicStoreSettings(fullSettings());
  assert.equal(unset.shop.location, "Aurora, Isabela");
  assert.equal(unset.shop.messengerUrl, "https://m.me/FixHubIsabela");
  for (const key of [
    "addressLine",
    "hours",
    "contactNumber",
    "supportEmail",
    "warrantyPolicyText",
    "warrantyDays",
    "priceNote",
    "gcash",
    "showGcashPublicly"
  ]) {
    assert.equal(key in unset.shop, false, key);
  }

  const set = serializePublicStoreSettings(
    fullSettings({
      shop: {
        location: "Aurora, Isabela",
        addressLine: "Test address line",
        hours: "Test hours",
        contactNumber: "09171112222",
        messengerUrl: "https://m.me/FixHubIsabela",
        supportEmail: "help@example.com",
        warrantyPolicyText: "Test warranty text",
        warrantyDays: 30,
        priceNote: "Test price note",
        showGcashPublicly: false
      }
    })
  );
  assert.equal(set.shop.addressLine, "Test address line");
  assert.equal(set.shop.hours, "Test hours");
  assert.equal(set.shop.contactNumber, "09171112222");
  assert.equal(set.shop.supportEmail, "help@example.com");
  assert.equal(set.shop.warrantyDays, 30);
  assert.equal(set.shop.priceNote, "Test price note");
  // GCash set in admin but toggle off: still hidden.
  assert.equal("gcash" in set.shop, false);
  assert.equal(JSON.stringify(set).includes("09170000000"), false);
});

test("GCash is public only when set AND showGcashPublicly is true", () => {
  const shown = serializePublicStoreSettings(
    fullSettings({ shop: { showGcashPublicly: true } })
  );
  assert.deepEqual(shown.shop.gcash, {
    accountName: "Secret GCash Name",
    number: "09170000000",
    qrUrl: ""
  });

  const toggleOnButUnset = serializePublicStoreSettings(
    fullSettings({
      shop: { showGcashPublicly: true },
      paymentDetails: { gcash: { accountName: "", number: "", qrUrl: "" } }
    })
  );
  assert.equal("gcash" in toggleOnButUnset.shop, false);
});

test("admin serializer carries shop with safe blank defaults", () => {
  const admin = serializeStoreSettings({ _id: "s2", storeName: "FixHub Isabela" });
  assert.deepEqual(admin.shop, {
    location: "Aurora, Isabela",
    addressLine: "",
    hours: "",
    contactNumber: "",
    messengerUrl: "https://m.me/FixHubIsabela",
    supportEmail: "",
    warrantyPolicyText: "",
    warrantyDays: null,
    priceNote: "",
    showGcashPublicly: false
  });
  assert.equal(admin.socialLinks.facebook, FIXHUB_FACEBOOK_URL);
  // Deliberately cleared messenger/location stay blank.
  const cleared = serializeStoreSettings({
    _id: "s3",
    storeName: "FixHub Isabela",
    shop: { location: "", messengerUrl: "" }
  });
  assert.equal(cleared.shop.location, "");
  assert.equal(cleared.shop.messengerUrl, "");
});

test("planner fills real Facebook URL for blank/legacy on default-named row only", () => {
  const blank = planStoreSettingsRebrandMigration({
    storeName: "FixHub Isabela",
    socialLinks: { facebook: "" }
  });
  assert.deepEqual(blank, [
    { path: "socialLinks.facebook", from: "", to: FIXHUB_FACEBOOK_URL }
  ]);

  const legacy = planStoreSettingsRebrandMigration({
    storeName: "FixHub Isabela",
    socialLinks: { facebook: "https://www.facebook.com/" }
  });
  assert.deepEqual(legacy, [
    {
      path: "socialLinks.facebook",
      from: "https://www.facebook.com/",
      to: FIXHUB_FACEBOOK_URL
    }
  ]);

  // Custom store name: blank is left alone.
  assert.deepEqual(
    planStoreSettingsRebrandMigration({
      storeName: "MJ Gadgets",
      socialLinks: { facebook: "" }
    }),
    []
  );
  // Custom Facebook URL: never touched.
  assert.deepEqual(
    planStoreSettingsRebrandMigration({
      storeName: "FixHub Isabela",
      socialLinks: { facebook: "https://www.facebook.com/custom-page" }
    }),
    []
  );
  // Already the real URL: idempotent, no write.
  assert.deepEqual(
    planStoreSettingsRebrandMigration({
      storeName: "FixHub Isabela",
      socialLinks: { facebook: FIXHUB_FACEBOOK_URL }
    }),
    []
  );
});
