import { Schema, defineModel } from "../db/model.js";

const mediaSchema = new Schema(
  {
    url: String,
    alt: String
  },
  { _id: false }
);

const shippingSchema = new Schema(
  {
    mode: {
      type: String,
      enum: ["fixed", "location"],
      default: "fixed"
    },
    fixedFee: {
      type: Number,
      default: 180
    },
    locationFees: [
      {
        label: String,
        keyword: String,
        fee: Number
      }
    ],
    currency: {
      type: String,
      default: "PHP"
    }
  },
  { _id: false }
);

const paymentOptionsSchema = new Schema(
  {
    stripe: { type: Boolean, default: true },
    paypal: { type: Boolean, default: true },
    gcash: { type: Boolean, default: true },
    maya: { type: Boolean, default: true },
    bankTransfer: { type: Boolean, default: true },
    cod: { type: Boolean, default: true }
  },
  { _id: false }
);

const walletDetailsSchema = new Schema(
  {
    accountName: String,
    number: String,
    qrUrl: String
  },
  { _id: false }
);

const bankTransferDetailsSchema = new Schema(
  {
    bankName: String,
    accountName: String,
    accountNumber: String,
    qrUrl: String
  },
  { _id: false }
);

const paymentDetailsSchema = new Schema(
  {
    gcash: {
      type: walletDetailsSchema,
      default: () => ({})
    },
    bankTransfer: {
      type: bankTransferDetailsSchema,
      default: () => ({})
    },
    proofOfPaymentRequired: {
      gcash: { type: Boolean, default: true },
      bankTransfer: { type: Boolean, default: true },
      maya: { type: Boolean, default: true },
      paypal: { type: Boolean, default: false },
      stripe: { type: Boolean, default: false },
      cod: { type: Boolean, default: false }
    }
  },
  { _id: false }
);

// Shop trust/contact settings. Blank = not set; public pages hide
// blank items. GCash name/number stay in paymentDetails.gcash only.
const shopSchema = new Schema(
  {
    location: { type: String, default: "Aurora, Isabela" },
    addressLine: { type: String, default: "" },
    hours: { type: String, default: "" },
    contactNumber: { type: String, default: "" },
    messengerUrl: { type: String, default: "https://m.me/FixHubIsabela" },
    supportEmail: { type: String, default: "" },
    warrantyPolicyText: { type: String, default: "" },
    warrantyDays: { type: Number, default: null },
    priceNote: { type: String, default: "" },
    showGcashPublicly: { type: Boolean, default: false }
  },
  { _id: false }
);

const socialLinksSchema = new Schema(
  {
    facebook: { type: String, default: "https://www.facebook.com/FixHubIsabela" },
    instagram: { type: String, default: "" },
    twitter: { type: String, default: "" },
    linkedin: { type: String, default: "" }
  },
  { _id: false }
);

const orderRulesSchema = new Schema(
  {
    autoCancelUnpaidHours: {
      type: Number,
      default: 24
    },
    refundWindowDays: {
      type: Number,
      default: 7
    },
    refundEligibleStatuses: {
      type: [String],
      default: ["delivered", "paid"]
    },
    guestCheckoutMethods: {
      type: [String],
      default: []
    }
  },
  { _id: false }
);

const promoCodeSchema = new Schema(
  {
    code: String,
    type: {
      type: String,
      enum: ["fixed", "percent"],
      default: "percent"
    },
    value: Number,
    active: {
      type: Boolean,
      default: true
    }
  },
  { _id: false }
);

const promotionSchema = new Schema(
  {
    bundle: {
      enabled: { type: Boolean, default: false },
      minQuantity: { type: Number, default: 2 },
      discountPercent: { type: Number, default: 10 },
      label: { type: String, default: "Bundle deal" }
    },
    freeGift: {
      enabled: { type: Boolean, default: false },
      buyQuantity: { type: Number, default: 2 },
      giftProductId: { type: String, default: "" }
    },
    limitedOffer: {
      enabled: { type: Boolean, default: false },
      title: { type: String, default: "Limited time offer" },
      endsAt: Date,
      discountPercent: { type: Number, default: 0 }
    },
    promoCodes: [promoCodeSchema]
  },
  { _id: false }
);

const contentSchema = new Schema(
  {
    announcement: { type: String, default: "Phone, laptop, and computer services in Aurora, Isabela." },
    heroEyebrow: { type: String, default: "Repair only - Aurora, Isabela" },
    heroTitle: {
      type: String,
      default: "Phone, laptop, and computer repair, checked first before you pay."
    },
    heroDescription: {
      type: String,
      default:
        "Any type of phone and laptop parts replacement, any computer part, OS installation and software, and custom PC builds part by part. Final price is confirmed after the unit is checked, before any work starts."
    },
    primaryCtaLabel: { type: String, default: "Book a repair" },
    secondaryCtaLabel: { type: String, default: "Track my repair" },
    featuredEyebrow: { type: String, default: "Services" },
    featuredTitle: { type: String, default: "What we do" },
    featuredCaption: {
      type: String,
      default: "Send the device model and the problem, and the price range is confirmed after check-up."
    },
    nextStepTitle: {
      type: String,
      default: "How repair works"
    },
    nextStepDescription: {
      type: String,
      default:
        "Book a repair, wait for the quote, approve the final price, then pick up your unit when it is ready. Warranty details are confirmed before repair."
    }
  },
  { _id: false }
);

const seoSchema = new Schema(
  {
    title: { type: String, default: "FixHub Isabela" },
    description: {
      type: String,
      default:
        "FixHub Isabela - phone, laptop, and computer services in Aurora, Isabela. Parts replacement, OS installation, software, and custom PC builds part by part."
    },
    socialImage: { type: String, default: "" }
  },
  { _id: false }
);

const notificationSchema = new Schema(
  {
    orderPlaced: { type: Boolean, default: true },
    paymentReceived: { type: Boolean, default: true },
    installmentDue: { type: Boolean, default: true },
    sellerSuspended: { type: Boolean, default: true },
    appealSubmitted: { type: Boolean, default: true },
    appealResolved: { type: Boolean, default: true }
  },
  { _id: false }
);

const mobileAppSchema = new Schema(
  {
    androidLatestVersion: {
      type: String,
      default: ""
    },
    androidMinimumVersion: {
      type: String,
      default: ""
    },
    androidUpdateUrl: {
      type: String,
      default: ""
    },
    androidUpdateMessage: {
      type: String,
      default: ""
    }
  },
  { _id: false }
);

const policyLinksSchema = new Schema(
  {
    privacyPolicyUrl: { type: String, default: "/privacy-policy" },
    shippingPolicyUrl: { type: String, default: "" },
    returnPolicyUrl: { type: String, default: "" },
    installmentTermsUrl: { type: String, default: "" }
  },
  { _id: false }
);

const maintenanceSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    message: {
      type: String,
      default: "We are making improvements and will be back shortly."
    },
    readOnly: { type: Boolean, default: false }
  },
  { _id: false }
);

const metricsSchema = new Schema(
  {
    cartAdds: { type: Number, default: 0 },
    lowStockThreshold: { type: Number, default: 5 },
    salesTrackingStartsAt: { type: Date, default: null }
  },
  { _id: false }
);

const installmentSchema = new Schema(
  {
    enabled: {
      type: Boolean,
      default: false
    },
    frequency: {
      type: String,
      enum: ["weekly", "monthly"],
      default: "weekly"
    },
    paymentCount: {
      type: Number,
      default: 8
    },
    downPaymentPercent: {
      type: Number,
      default: 10
    },
    serviceFeePercent: {
      type: Number,
      default: 0
    },
    gracePeriodDays: {
      type: Number,
      default: 3
    },
    releaseCondition: {
      type: String,
      enum: ["after_full_payment", "admin_approved_early_release"],
      default: "after_full_payment"
    },
    allowDeliveredOrdersRefund: {
      type: Boolean,
      default: false
    }
  },
  { _id: false }
);

const storeSettingsSchema = new Schema(
  {
    storeName: {
      type: String,
      default: "FixHub Isabela",
      trim: true
    },
    logo: mediaSchema,
    banner: mediaSchema,
    heroImage: mediaSchema,
    backgroundImage: mediaSchema,
    favicon: mediaSchema,
    backgroundOverlay: {
      type: Number,
      default: 0.5
    },
    shop: {
      type: shopSchema,
      default: () => ({})
    },
    shipping: {
      type: shippingSchema,
      default: () => ({})
    },
    paymentOptions: {
      type: paymentOptionsSchema,
      default: () => ({})
    },
    paymentDetails: {
      type: paymentDetailsSchema,
      default: () => ({})
    },
    orderRules: {
      type: orderRulesSchema,
      default: () => ({})
    },
    promotions: {
      type: promotionSchema,
      default: () => ({})
    },
    content: {
      type: contentSchema,
      default: () => ({})
    },
    seo: {
      type: seoSchema,
      default: () => ({})
    },
    socialLinks: {
      type: socialLinksSchema,
      default: () => ({})
    },
    notifications: {
      type: notificationSchema,
      default: () => ({})
    },
    mobileApp: {
      type: mobileAppSchema,
      default: () => ({})
    },
    policyLinks: {
      type: policyLinksSchema,
      default: () => ({})
    },
    maintenance: {
      type: maintenanceSchema,
      default: () => ({})
    },
    metrics: {
      type: metricsSchema,
      default: () => ({})
    },
    installment: {
      type: installmentSchema,
      default: () => ({})
    }
  },
  { timestamps: true }
);

export const StoreSettings = defineModel("StoreSettings", storeSettingsSchema, { table: "store_settings" });
