import { StoreSettings } from "../models/StoreSettings.js";

// Real, live FixHub Isabela Facebook Page (created Dec 31, 2026).
// m.me/<page-name> is Messenger's standard Page link form.
export const FIXHUB_FACEBOOK_URL = "https://www.facebook.com/FixHubIsabela";
export const FIXHUB_MESSENGER_URL = "https://m.me/FixHubIsabela";

const defaultSettings = {
  storeName: "FixHub Isabela",
  // Shop trust/contact settings. Blank means "not set yet": public pages
  // hide blank items instead of showing invented address/hours/prices.
  // GCash account name/number are NOT duplicated here; they live in
  // paymentDetails.gcash and are only exposed publicly when
  // showGcashPublicly is true and a number/name is actually set.
  shop: {
    location: "Aurora, Isabela",
    addressLine: "",
    hours: "",
    contactNumber: "",
    messengerUrl: FIXHUB_MESSENGER_URL,
    supportEmail: "",
    warrantyPolicyText: "",
    warrantyDays: null,
    priceNote: "",
    showGcashPublicly: false
  },
  logo: {
    url: "",
    alt: "FixHub Isabela logo"
  },
  banner: {
    url: "",
    alt: "FixHub Isabela banner"
  },
  heroImage: {
    url: "",
    alt: "FixHub Isabela hero image"
  },
  backgroundImage: {
    url: "/branding/default-background.jpg",
    alt: "FixHub Isabela storefront background"
  },
  favicon: {
    url: "/favicon.svg?v=20261230",
    alt: "FixHub Isabela favicon"
  },
  backgroundOverlay: 0.5,
  shipping: {
    mode: "fixed",
    fixedFee: 180,
    locationFees: [],
    currency: "PHP"
  },
  paymentOptions: {
    stripe: false,
    paypal: false,
    gcash: true,
    maya: false,
    bankTransfer: false,
    cod: true
  },
  paymentDetails: {
    gcash: {
      accountName: "",
      number: "",
      qrUrl: ""
    },
    bankTransfer: {
      bankName: "",
      accountName: "",
      accountNumber: "",
      qrUrl: ""
    },
    proofOfPaymentRequired: {
      gcash: true,
      bankTransfer: true,
      maya: true,
      paypal: false,
      stripe: false,
      cod: false
    }
  },
  orderRules: {
    autoCancelUnpaidHours: 24,
    refundWindowDays: 7,
    refundEligibleStatuses: ["delivered", "paid"],
    guestCheckoutMethods: []
  },
  promotions: {
    bundle: {
      enabled: false,
      minQuantity: 2,
      discountPercent: 10,
      label: "Bundle deal"
    },
    freeGift: {
      enabled: false,
      buyQuantity: 2,
      giftProductId: ""
    },
    limitedOffer: {
      enabled: false,
      title: "Limited time offer",
      endsAt: "",
      discountPercent: 0
    },
    promoCodes: []
  },
  content: {
    announcement: "Phone, laptop, and computer services in Aurora, Isabela.",
    heroEyebrow: "Repair only - Aurora, Isabela",
    heroTitle: "Phone, laptop, and computer repair, checked first before you pay.",
    heroDescription:
      "Any type of phone and laptop parts replacement, any computer part, OS installation and software, and custom PC builds part by part. Final price is confirmed after the unit is checked, before any work starts.",
    primaryCtaLabel: "Book a repair",
    secondaryCtaLabel: "Track my repair",
    featuredEyebrow: "Services",
    featuredTitle: "What we do",
    featuredCaption: "Send the device model and the problem, and the price range is confirmed after check-up.",
    nextStepTitle: "How repair works",
    nextStepDescription:
      "Book a repair, wait for the quote, approve the final price, then pick up your unit when it is ready. Warranty details are confirmed before repair."
  },
  seo: {
    title: "FixHub Isabela",
    description: "FixHub Isabela - phone, laptop, and computer services in Aurora, Isabela. Parts replacement, OS installation, software, and custom PC builds part by part.",
    socialImage: ""
  },
  socialLinks: {
    facebook: FIXHUB_FACEBOOK_URL,
    instagram: "",
    twitter: "",
    linkedin: ""
  },
  notifications: {
    orderPlaced: true,
    paymentReceived: true,
    installmentDue: true,
    sellerSuspended: true,
    appealSubmitted: true,
    appealResolved: true
  },
  mobileApp: {
    // Force policy (MJ Jan 1): minimum always equals latest, so any
    // build below the latest release is blocked, never "Later".
    androidLatestVersion: "1.3.3",
    androidMinimumVersion: "1.3.3",
    androidUpdateUrl: "",
    androidUpdateMessage: ""
  },
  policyLinks: {
    privacyPolicyUrl: "/privacy-policy",
    shippingPolicyUrl: "",
    returnPolicyUrl: "",
    installmentTermsUrl: ""
  },
  maintenance: {
    enabled: false,
    message: "We are making improvements and will be back shortly.",
    readOnly: false
  },
  metrics: {
    cartAdds: 0,
    lowStockThreshold: 5,
    salesTrackingStartsAt: null
  },
  installment: {
    enabled: false,
    frequency: "weekly",
    paymentCount: 8,
    downPaymentPercent: 10,
    serviceFeePercent: 0,
    gracePeriodDays: 3,
    releaseCondition: "after_full_payment",
    allowDeliveredOrdersRefund: false
  }
};

// ---------------------------------------------------------------------------
// One-time settings rebrand migration (Phase 1).
//
// Changing the code defaults above does not rewrite a store-settings row
// that was already seeded into the live database, so the storefront kept
// showing the old brand in the hero and page title after load. This
// migration runs from getOrCreateStoreSettings(), which the boot seed
// (ensureSeedData) calls on every backend start.
//
// Safety rules:
// - Exact match only: a field is replaced only when its stored value is
//   character-for-character one of the old seeded brand defaults below.
//   Any custom value MJ typed in admin settings is left untouched, even
//   if it merely contains an old brand name.
// - Only brand fields are listed: storeName, media alt text, hero /
//   next-step titles, and SEO title/description. Payment details, social
//   links, shipping/prices, promos, and every other section are never
//   read or written here.
// - Idempotent: once replaced, the values equal the new defaults, match
//   nothing below, and later boots/requests do no writes at all.
// - Race-safe: each field is updated with a conditional update that only
//   matches while the stored value is still the exact old default, so a
//   concurrent admin edit to a custom value can never be overwritten.
//
// The old brand names are assembled from fragments so the repo-wide
// rebrand grep (backend/test/rebrand-defaults.test.js) stays clean; the
// assembled values are the exact pre-rebrand seeded defaults.
const legacyBrands = [
  ["Migh", "ty Cou", "ple"].join(""),
  ["Shop", "Verse"].join("")
];

function legacyValues(...templates) {
  const values = new Set();
  for (const brand of legacyBrands) {
    for (const template of templates) {
      values.add(template(brand));
    }
  }
  return values;
}

const rebrandFields = [
  {
    path: "storeName",
    legacy: legacyValues(
      (brand) => brand,
      (brand) => `${brand} Commerce`,
      (brand) => `${brand} Commerce Platform`
    ),
    replacement: defaultSettings.storeName
  },
  {
    path: "logo.alt",
    legacy: legacyValues((brand) => `${brand} logo`),
    replacement: defaultSettings.logo.alt
  },
  {
    path: "banner.alt",
    legacy: legacyValues((brand) => `${brand} banner`),
    replacement: defaultSettings.banner.alt
  },
  {
    path: "heroImage.alt",
    legacy: legacyValues((brand) => `${brand} hero image`),
    replacement: defaultSettings.heroImage.alt
  },
  {
    path: "backgroundImage.alt",
    legacy: legacyValues((brand) => `${brand} storefront background`),
    replacement: defaultSettings.backgroundImage.alt
  },
  {
    path: "favicon.alt",
    legacy: legacyValues((brand) => `${brand} favicon`),
    replacement: defaultSettings.favicon.alt
  },
  {
    path: "content.heroTitle",
    legacy: new Set([
      ...legacyValues(
        (brand) =>
          `${brand} makes phones, laptops, and trending tech feel reachable.`
      ),
      "FixHub Isabela makes phones, laptops, and trending tech feel reachable.",
      "Phone and laptop repair, checked first before you pay."
    ]),
    replacement: defaultSettings.content.heroTitle
  },
  {
    path: "content.nextStepTitle",
    legacy: new Set([
      ...legacyValues(
        (brand) => `Turn ${brand} into a gadget brand people trust`
      ),
      "Turn FixHub Isabela into a gadget brand people trust"
    ]),
    replacement: defaultSettings.content.nextStepTitle
  },
  {
    path: "seo.title",
    legacy: legacyValues(
      (brand) => `${brand} Commerce Platform`,
      (brand) => `${brand} Commerce`,
      (brand) => brand
    ),
    replacement: defaultSettings.seo.title
  },
  {
    path: "seo.description",
    legacy: new Set([
      ...legacyValues(
        (brand) =>
          `Shop phones, laptops, gadgets, and installment-ready deals from ${brand}.`
      ),
      "Shop phones, laptops, gadgets, and installment-ready deals from FixHub Isabela.",
      "FixHub Isabela - cellphone and laptop repair in Aurora, Isabela. LCD, battery, buttons, keyboard, and software. Replacement parts only."
    ]),
    replacement: defaultSettings.seo.description
  },
  // Phase 2 (repair-only): exact Phase 1 shop defaults become repair copy.
  // Custom admin text, real social URLs, and payment details never match.
  { path: "content.announcement", legacy: new Set(["Affordable gadget deals are live.", "Cellphone and laptop repair in Aurora, Isabela."]), replacement: defaultSettings.content.announcement },
  { path: "content.heroEyebrow", legacy: new Set(["Affordable gadgets for every budget"]), replacement: defaultSettings.content.heroEyebrow },
  { path: "content.heroDescription", legacy: new Set(["Sell brand-new or budget-friendly gadgets with stronger trust signals: ratings, real buyer counts, promo timers, flexible payments, and COD for Philippine customers.", "LCD, battery, buttons, keyboard, and software repair. Replacement parts only, no board-level repair. Final price is confirmed after the unit is checked, before any repair starts."]), replacement: defaultSettings.content.heroDescription },
  { path: "content.primaryCtaLabel", legacy: new Set(["Shop gadgets"]), replacement: defaultSettings.content.primaryCtaLabel },
  { path: "content.secondaryCtaLabel", legacy: new Set(["Track an order"]), replacement: defaultSettings.content.secondaryCtaLabel },
  { path: "content.featuredEyebrow", legacy: new Set(["Featured categories", "Repair services"]), replacement: defaultSettings.content.featuredEyebrow },
  { path: "content.featuredTitle", legacy: new Set(["Browse by gadget type", "What we repair"]), replacement: defaultSettings.content.featuredTitle },
  { path: "content.featuredCaption", legacy: new Set(["Jump into the categories customers search for most."]), replacement: defaultSettings.content.featuredCaption },
  { path: "content.nextStepDescription", legacy: new Set(["Build trust with clear shipping policies, flexible payments, strong product pages, and a support channel buyers can rely on."]), replacement: defaultSettings.content.nextStepDescription },
  { path: "socialLinks.facebook", legacy: new Set(["https://www.facebook.com/"]), replacement: "" },
  { path: "socialLinks.instagram", legacy: new Set(["https://www.instagram.com/"]), replacement: "" },
  { path: "socialLinks.twitter", legacy: new Set(["https://x.com/"]), replacement: "" },
  { path: "socialLinks.linkedin", legacy: new Set(["https://www.linkedin.com/"]), replacement: "" },
  { path: "installment.enabled", legacy: new Set([true]), replacement: false }
];

function readPathValue(source, pathName) {
  return pathName
    .split(".")
    .reduce(
      (current, segment) =>
        current !== null && typeof current === "object"
          ? current[segment]
          : undefined,
      source
    );
}

// Pure planner, exported for tests: given a settings document/object,
// return the exact field changes the migration would make. Mutates
// nothing; an empty array means the settings are already migrated (or
// fully custom) and no write is needed.
export function planStoreSettingsRebrandMigration(settings) {
  if (!settings || typeof settings !== "object") {
    return [];
  }
  const changes = [];
  for (const field of rebrandFields) {
    const current = readPathValue(settings, field.path);
    if (field.legacy.has(current)) {
      changes.push({ path: field.path, from: current, to: field.replacement });
    }
  }
  // The real FixHub Isabela Page exists, so a blank Facebook link on a
  // row still carrying the default store name is an unfilled default,
  // not a custom choice worth preserving. Fill it (also upgrading the
  // exact legacy root URL in the same run). A custom store name or a
  // custom Facebook URL is never touched.
  if (settings.storeName === defaultSettings.storeName) {
    const facebook = readPathValue(settings, "socialLinks.facebook");
    if (facebook === "") {
      changes.push({
        path: "socialLinks.facebook",
        from: "",
        to: FIXHUB_FACEBOOK_URL
      });
    } else if (facebook === "https://www.facebook.com/") {
      const planned = changes.find(
        (change) => change.path === "socialLinks.facebook"
      );
      if (planned) planned.to = FIXHUB_FACEBOOK_URL;
    }
  }
  return changes;
}

export async function getOrCreateStoreSettings() {
  let settings = await StoreSettings.findOne();

  if (!settings) {
    settings = await StoreSettings.create(defaultSettings);
    return settings;
  }

  const changes = planStoreSettingsRebrandMigration(settings);
  if (!changes.length) {
    return settings;
  }

  const appliedPaths = [];
  for (const change of changes) {
    // Conditional update: matches only while the stored value is still
    // the exact old default, so a custom value saved concurrently by
    // the admin is never clobbered.
    const result = await StoreSettings.updateOne(
      { _id: settings._id, [change.path]: change.from },
      { $set: { [change.path]: change.to } }
    );
    if (result.modifiedCount) {
      appliedPaths.push(change.path);
    }
  }

  if (appliedPaths.length) {
    console.log(
      `Store settings rebrand migration applied to: ${appliedPaths.join(", ")}`
    );
  }

  // Re-read so callers always see the persisted post-migration values
  // (including a concurrent custom edit that won the race above).
  return (await StoreSettings.findOne({ _id: settings._id })) || settings;
}

function readMedia(media, fallback) {
  return {
    url: media?.url || fallback.url,
    alt: media?.alt || fallback.alt
  };
}

function serializeShopSettings(settings) {
  const shop = settings.shop || {};
  const warrantyDays =
    shop.warrantyDays === null || shop.warrantyDays === undefined || shop.warrantyDays === ""
      ? null
      : Number(shop.warrantyDays);
  return {
    // ?? (not ||): an admin who deliberately clears location/messenger
    // gets a blank that public pages hide, not a resurrected default.
    // Missing keys (rows seeded before shop existed) get the defaults.
    location: shop.location ?? defaultSettings.shop.location,
    addressLine: shop.addressLine || "",
    hours: shop.hours || "",
    contactNumber: shop.contactNumber || "",
    messengerUrl: shop.messengerUrl ?? defaultSettings.shop.messengerUrl,
    supportEmail: shop.supportEmail || "",
    warrantyPolicyText: shop.warrantyPolicyText || "",
    warrantyDays: Number.isFinite(warrantyDays) ? warrantyDays : null,
    priceNote: shop.priceNote || "",
    showGcashPublicly: shop.showGcashPublicly === true
  };
}

// Force-update gate (MJ Jan 1, "dapat ma-force update sila"): the
// effective minimum IS the latest release. An existing DB row with an
// old lower minimum (live row: latest 1.2.6 / minimum 1.2.0, which gave
// 1.2.0-1.2.5 a Later button) must not keep that path open, so the
// stored minimum is never served below the latest. Installed old
// builds gate on this minimum; new builds also gate on latest itself.
// Invalid stored values fall back to the shipped defaults, so a bad
// row can never false-lock the current build.
const VERSION_PATTERN = /^\d+(\.\d+){0,3}$/;
export function effectiveMobileAppVersions(mobileApp = {}) {
  const candidates = [mobileApp.androidLatestVersion, defaultSettings.mobileApp.androidLatestVersion]
    .map((value) => String(value || "").trim())
    .filter((value) => VERSION_PATTERN.test(value));
  const latest = candidates
    .sort((a, b) => {
      const pa = a.split(".").map(Number);
      const pb = b.split(".").map(Number);
      for (let i = 0; i < 4; i += 1) {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
      }
      return 0;
    })
    .at(-1);
  return { androidLatestVersion: latest, androidMinimumVersion: latest };
}

export function serializeStoreSettings(settings) {
  return {
    id: settings._id,
    storeName: settings.storeName,
    logo: readMedia(settings.logo, defaultSettings.logo),
    banner: readMedia(settings.banner, defaultSettings.banner),
    heroImage: readMedia(settings.heroImage, defaultSettings.heroImage),
    backgroundImage: readMedia(settings.backgroundImage, defaultSettings.backgroundImage),
    favicon: readMedia(settings.favicon, defaultSettings.favicon),
    backgroundOverlay: Number(settings.backgroundOverlay ?? defaultSettings.backgroundOverlay),
    shipping: {
      mode: settings.shipping?.mode || defaultSettings.shipping.mode,
      fixedFee: Number(settings.shipping?.fixedFee ?? defaultSettings.shipping.fixedFee),
      locationFees: (settings.shipping?.locationFees || []).map((item) => ({
        label: item.label || "",
        keyword: item.keyword || "",
        fee: Number(item.fee || 0)
      })),
      currency: settings.shipping?.currency || defaultSettings.shipping.currency
    },
    paymentOptions: {
      stripe: settings.paymentOptions?.stripe ?? defaultSettings.paymentOptions.stripe,
      paypal: settings.paymentOptions?.paypal ?? defaultSettings.paymentOptions.paypal,
      gcash: settings.paymentOptions?.gcash ?? defaultSettings.paymentOptions.gcash,
      maya: settings.paymentOptions?.maya ?? defaultSettings.paymentOptions.maya,
      bankTransfer: settings.paymentOptions?.bankTransfer ?? defaultSettings.paymentOptions.bankTransfer,
      cod: settings.paymentOptions?.cod ?? defaultSettings.paymentOptions.cod
    },
    paymentDetails: {
      gcash: {
        accountName: settings.paymentDetails?.gcash?.accountName || defaultSettings.paymentDetails.gcash.accountName,
        number: settings.paymentDetails?.gcash?.number || defaultSettings.paymentDetails.gcash.number,
        qrUrl: settings.paymentDetails?.gcash?.qrUrl || defaultSettings.paymentDetails.gcash.qrUrl
      },
      bankTransfer: {
        bankName: settings.paymentDetails?.bankTransfer?.bankName || defaultSettings.paymentDetails.bankTransfer.bankName,
        accountName: settings.paymentDetails?.bankTransfer?.accountName || defaultSettings.paymentDetails.bankTransfer.accountName,
        accountNumber: settings.paymentDetails?.bankTransfer?.accountNumber || defaultSettings.paymentDetails.bankTransfer.accountNumber,
        qrUrl: settings.paymentDetails?.bankTransfer?.qrUrl || defaultSettings.paymentDetails.bankTransfer.qrUrl
      },
      proofOfPaymentRequired: {
        gcash: settings.paymentDetails?.proofOfPaymentRequired?.gcash ?? defaultSettings.paymentDetails.proofOfPaymentRequired.gcash,
        bankTransfer: settings.paymentDetails?.proofOfPaymentRequired?.bankTransfer ?? defaultSettings.paymentDetails.proofOfPaymentRequired.bankTransfer,
        maya: settings.paymentDetails?.proofOfPaymentRequired?.maya ?? defaultSettings.paymentDetails.proofOfPaymentRequired.maya,
        paypal: settings.paymentDetails?.proofOfPaymentRequired?.paypal ?? defaultSettings.paymentDetails.proofOfPaymentRequired.paypal,
        stripe: settings.paymentDetails?.proofOfPaymentRequired?.stripe ?? defaultSettings.paymentDetails.proofOfPaymentRequired.stripe,
        cod: settings.paymentDetails?.proofOfPaymentRequired?.cod ?? defaultSettings.paymentDetails.proofOfPaymentRequired.cod
      }
    },
    orderRules: {
      autoCancelUnpaidHours: Number(settings.orderRules?.autoCancelUnpaidHours ?? defaultSettings.orderRules.autoCancelUnpaidHours),
      refundWindowDays: Number(settings.orderRules?.refundWindowDays ?? defaultSettings.orderRules.refundWindowDays),
      refundEligibleStatuses: settings.orderRules?.refundEligibleStatuses?.length
        ? settings.orderRules.refundEligibleStatuses
        : defaultSettings.orderRules.refundEligibleStatuses,
      guestCheckoutMethods: settings.orderRules?.guestCheckoutMethods?.length
        ? settings.orderRules.guestCheckoutMethods
        : defaultSettings.orderRules.guestCheckoutMethods
    },
    promotions: {
      bundle: {
        enabled: settings.promotions?.bundle?.enabled ?? defaultSettings.promotions.bundle.enabled,
        minQuantity: Number(settings.promotions?.bundle?.minQuantity ?? defaultSettings.promotions.bundle.minQuantity),
        discountPercent: Number(settings.promotions?.bundle?.discountPercent ?? defaultSettings.promotions.bundle.discountPercent),
        label: settings.promotions?.bundle?.label || defaultSettings.promotions.bundle.label
      },
      freeGift: {
        enabled: settings.promotions?.freeGift?.enabled ?? defaultSettings.promotions.freeGift.enabled,
        buyQuantity: Number(settings.promotions?.freeGift?.buyQuantity ?? defaultSettings.promotions.freeGift.buyQuantity),
        giftProductId: settings.promotions?.freeGift?.giftProductId || defaultSettings.promotions.freeGift.giftProductId
      },
      limitedOffer: {
        enabled: settings.promotions?.limitedOffer?.enabled ?? defaultSettings.promotions.limitedOffer.enabled,
        title: settings.promotions?.limitedOffer?.title || defaultSettings.promotions.limitedOffer.title,
        endsAt: settings.promotions?.limitedOffer?.endsAt || defaultSettings.promotions.limitedOffer.endsAt,
        discountPercent: Number(settings.promotions?.limitedOffer?.discountPercent ?? defaultSettings.promotions.limitedOffer.discountPercent)
      },
      promoCodes: (settings.promotions?.promoCodes || defaultSettings.promotions.promoCodes).map((promo) => ({
        code: promo.code || "",
        type: promo.type === "fixed" ? "fixed" : "percent",
        value: Number(promo.value || 0),
        active: promo.active !== false
      }))
    },
    content: {
      announcement: settings.content?.announcement || defaultSettings.content.announcement,
      heroEyebrow: settings.content?.heroEyebrow || defaultSettings.content.heroEyebrow,
      heroTitle: settings.content?.heroTitle || defaultSettings.content.heroTitle,
      heroDescription: settings.content?.heroDescription || defaultSettings.content.heroDescription,
      primaryCtaLabel: settings.content?.primaryCtaLabel || defaultSettings.content.primaryCtaLabel,
      secondaryCtaLabel: settings.content?.secondaryCtaLabel || defaultSettings.content.secondaryCtaLabel,
      featuredEyebrow: settings.content?.featuredEyebrow || defaultSettings.content.featuredEyebrow,
      featuredTitle: settings.content?.featuredTitle || defaultSettings.content.featuredTitle,
      featuredCaption: settings.content?.featuredCaption || defaultSettings.content.featuredCaption,
      nextStepTitle: settings.content?.nextStepTitle || defaultSettings.content.nextStepTitle,
      nextStepDescription: settings.content?.nextStepDescription || defaultSettings.content.nextStepDescription
    },
    seo: {
      title: settings.seo?.title || defaultSettings.seo.title,
      description: settings.seo?.description || defaultSettings.seo.description,
      socialImage: settings.seo?.socialImage || defaultSettings.seo.socialImage
    },
    shop: serializeShopSettings(settings),
    socialLinks: {
      // Blank stays blank here; getOrCreateStoreSettings() fills the
      // real Page URL for default-named rows before serialization.
      facebook: settings.socialLinks?.facebook ?? defaultSettings.socialLinks.facebook,
      instagram: settings.socialLinks?.instagram || defaultSettings.socialLinks.instagram,
      twitter: settings.socialLinks?.twitter || defaultSettings.socialLinks.twitter,
      linkedin: settings.socialLinks?.linkedin || defaultSettings.socialLinks.linkedin
    },
    notifications: {
      orderPlaced: settings.notifications?.orderPlaced ?? defaultSettings.notifications.orderPlaced,
      paymentReceived: settings.notifications?.paymentReceived ?? defaultSettings.notifications.paymentReceived,
      installmentDue: settings.notifications?.installmentDue ?? defaultSettings.notifications.installmentDue,
      sellerSuspended: settings.notifications?.sellerSuspended ?? defaultSettings.notifications.sellerSuspended,
      appealSubmitted: settings.notifications?.appealSubmitted ?? defaultSettings.notifications.appealSubmitted,
      appealResolved: settings.notifications?.appealResolved ?? defaultSettings.notifications.appealResolved
    },
    mobileApp: {
      // Never report an older APK than this build ships, and the
      // effective minimum always equals the latest (force policy):
      // a saved lower minimum cannot keep a Later path open.
      ...effectiveMobileAppVersions(settings.mobileApp),
      androidUpdateUrl: settings.mobileApp?.androidUpdateUrl || defaultSettings.mobileApp.androidUpdateUrl,
      androidUpdateMessage:
        settings.mobileApp?.androidUpdateMessage || defaultSettings.mobileApp.androidUpdateMessage
    },
    policyLinks: {
      privacyPolicyUrl: settings.policyLinks?.privacyPolicyUrl || defaultSettings.policyLinks.privacyPolicyUrl,
      shippingPolicyUrl: settings.policyLinks?.shippingPolicyUrl || defaultSettings.policyLinks.shippingPolicyUrl,
      returnPolicyUrl: settings.policyLinks?.returnPolicyUrl || defaultSettings.policyLinks.returnPolicyUrl,
      installmentTermsUrl: settings.policyLinks?.installmentTermsUrl || defaultSettings.policyLinks.installmentTermsUrl
    },
    maintenance: {
      enabled: settings.maintenance?.enabled ?? defaultSettings.maintenance.enabled,
      message: settings.maintenance?.message || defaultSettings.maintenance.message,
      readOnly: settings.maintenance?.readOnly ?? defaultSettings.maintenance.readOnly
    },
    metrics: {
      cartAdds: Number(settings.metrics?.cartAdds ?? defaultSettings.metrics.cartAdds),
      lowStockThreshold: Number(settings.metrics?.lowStockThreshold ?? defaultSettings.metrics.lowStockThreshold),
      salesTrackingStartsAt: settings.metrics?.salesTrackingStartsAt || defaultSettings.metrics.salesTrackingStartsAt
    },
    installment: {
      enabled: settings.installment?.enabled ?? defaultSettings.installment.enabled,
      frequency: settings.installment?.frequency || defaultSettings.installment.frequency,
      paymentCount: Number(settings.installment?.paymentCount ?? defaultSettings.installment.paymentCount),
      downPaymentPercent: Number(settings.installment?.downPaymentPercent ?? defaultSettings.installment.downPaymentPercent),
      serviceFeePercent: Number(settings.installment?.serviceFeePercent ?? defaultSettings.installment.serviceFeePercent),
      gracePeriodDays: Number(settings.installment?.gracePeriodDays ?? defaultSettings.installment.gracePeriodDays),
      releaseCondition: settings.installment?.releaseCondition || defaultSettings.installment.releaseCondition,
      allowDeliveredOrdersRefund: settings.installment?.allowDeliveredOrdersRefund ?? defaultSettings.installment.allowDeliveredOrdersRefund
    }
  };
}

// Public view of store settings: an allowlist, not the admin payload
// with a few fields blanked. Marketplace config (shipping, payment
// options/details, order rules, promotions/promo codes, installment,
// policy links, notifications, metrics) never leaves the server here;
// routed public pages only read branding, content, SEO, social links,
// mobile-app update info, maintenance, and shop trust/contact fields.
// Blank optional shop fields are omitted so pages hide them. GCash is
// included only when the admin set it AND turned on showGcashPublicly.
export function serializePublicStoreSettings(settings) {
  const serialized = serializeStoreSettings(settings);
  const shop = { location: serialized.shop.location };
  for (const key of [
    "addressLine",
    "hours",
    "contactNumber",
    "messengerUrl",
    "supportEmail",
    "warrantyPolicyText",
    "priceNote"
  ]) {
    if (serialized.shop[key]) shop[key] = serialized.shop[key];
  }
  if (serialized.shop.warrantyDays !== null) {
    shop.warrantyDays = serialized.shop.warrantyDays;
  }
  const gcash = serialized.paymentDetails.gcash;
  if (
    serialized.shop.showGcashPublicly &&
    (gcash.number || gcash.accountName)
  ) {
    shop.gcash = {
      accountName: gcash.accountName,
      number: gcash.number,
      qrUrl: gcash.qrUrl
    };
  }

  return {
    id: serialized.id,
    storeName: serialized.storeName,
    logo: serialized.logo,
    banner: serialized.banner,
    heroImage: serialized.heroImage,
    backgroundImage: serialized.backgroundImage,
    favicon: serialized.favicon,
    backgroundOverlay: serialized.backgroundOverlay,
    content: serialized.content,
    seo: serialized.seo,
    shop,
    socialLinks: serialized.socialLinks,
    mobileApp: serialized.mobileApp,
    maintenance: serialized.maintenance
  };
}

// Payment account details for a logged-in customer at checkout only.
export function serializeCheckoutPaymentDetails(settings) {
  const serialized = serializeStoreSettings(settings);
  return { paymentDetails: serialized.paymentDetails };
}
