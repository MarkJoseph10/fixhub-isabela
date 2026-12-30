import { createContext, useContext, useEffect, useMemo, useState } from "react";
import api from "../api/client";
import { resolveMediaUrl } from "../utils/media";

const StoreSettingsContext = createContext(null);
const STORE_SETTINGS_CACHE_KEY = "fixhub-store-settings-cache";

const fallbackSettings = {
  storeName: "FixHub Isabela",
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
    facebook: "",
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
    androidLatestVersion: "",
    androidMinimumVersion: "",
    androidUpdateUrl: "",
    androidUpdateMessage: ""
  },
  policyLinks: {
    privacyPolicyUrl: "/privacy-policy",
    shippingPolicyUrl: "/shipping-policy",
    returnPolicyUrl: "/return-policy",
    installmentTermsUrl: ""
  },
  maintenance: {
    enabled: false,
    message: "We are making improvements and will be back shortly.",
    readOnly: false
  },
  metrics: {
    cartAdds: 0,
    lowStockThreshold: 5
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

export function StoreSettingsProvider({ children }) {
  const [settings, setSettings] = useState(fallbackSettings);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const cachedValue = window.localStorage.getItem(STORE_SETTINGS_CACHE_KEY);

      if (!cachedValue) {
        return;
      }

      const parsedValue = JSON.parse(cachedValue);

      if (parsedValue && typeof parsedValue === "object") {
        setSettings((current) => ({
          ...current,
          ...parsedValue
        }));
        setLoading(false);
      }
    } catch {
      // Ignore bad cache values and continue with live fetch.
    }
  }, []);

  useEffect(() => {
    const rawFaviconUrl = settings.favicon?.url || fallbackSettings.favicon.url;
    const versionedFaviconUrl =
      rawFaviconUrl === "/favicon.svg" ? "/favicon.svg?v=20261230" : rawFaviconUrl;
    const faviconHref = resolveMediaUrl(versionedFaviconUrl);
    const faviconType = faviconHref.includes(".ico")
      ? "image/x-icon"
      : faviconHref.includes(".svg")
        ? "image/svg+xml"
        : "image/png";

    document.title = settings.seo?.title || (settings.storeName || "FixHub Isabela");

    let favicon = document.querySelector("link[data-store-favicon='true']");

    if (!favicon) {
      favicon = document.createElement("link");
      favicon.setAttribute("data-store-favicon", "true");
      document.head.appendChild(favicon);
    }

    favicon.setAttribute("rel", "icon");
    favicon.setAttribute("type", faviconType);
    favicon.setAttribute("href", faviconHref);
  }, [settings.favicon?.url, settings.storeName]);

  async function refreshSettings() {
    try {
      const { data } = await api.get("/settings/public");
      setSettings(data);
      try {
        window.localStorage.setItem(STORE_SETTINGS_CACHE_KEY, JSON.stringify(data));
      } catch {
        // Ignore storage failures.
      }
      return data;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshSettings().catch(() => {
      setLoading(false);
    });
  }, []);

  const value = useMemo(
    () => ({
      settings,
      loading,
      setSettings,
      refreshSettings
    }),
    [loading, settings]
  );

  return <StoreSettingsContext.Provider value={value}>{children}</StoreSettingsContext.Provider>;
}

export function useStoreSettings() {
  return useContext(StoreSettingsContext);
}
