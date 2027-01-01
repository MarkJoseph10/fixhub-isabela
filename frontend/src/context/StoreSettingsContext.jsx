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
  // Shop trust/contact fields; blank items are hidden on public pages.
  shop: {
    location: "Aurora, Isabela",
    addressLine: "",
    hours: "",
    contactNumber: "",
    messengerUrl: "https://m.me/FixHubIsabela",
    supportEmail: "",
    warrantyPolicyText: "",
    warrantyDays: null,
    priceNote: ""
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
    facebook: "https://www.facebook.com/FixHubIsabela",
    instagram: "",
    twitter: "",
    linkedin: ""
  },
  mobileApp: {
    androidLatestVersion: "1.2.8",
    androidMinimumVersion: "1.2.8",
    androidUpdateUrl: "",
    androidUpdateMessage: ""
  },
  maintenance: {
    enabled: false,
    message: "We are making improvements and will be back shortly.",
    readOnly: false
  }
};

function readSettingsSnapshot() {
  // Last-known PUBLIC settings only (name/logo/hours/content). Rendered
  // on first paint, then replaced by the live /settings/public fetch.
  // Booking/auth/track/payment never read this snapshot.
  try {
    const raw = window.localStorage.getItem(STORE_SETTINGS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const data = parsed && parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

export function StoreSettingsProvider({ children }) {
  const [snapshot] = useState(readSettingsSnapshot);
  const [settings, setSettings] = useState(() =>
    snapshot ? { ...fallbackSettings, ...snapshot } : fallbackSettings
  );
  const [loading, setLoading] = useState(!snapshot);
  // True only after a live /settings/public fetch succeeds this session.
  // The native force-update gate reads this: fallback/cached settings
  // (API down, offline) must never lock the app, only verified server
  // settings may block a below-latest build.
  const [settingsVerified, setSettingsVerified] = useState(false);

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
      setSettingsVerified(true);
      try {
        window.localStorage.setItem(STORE_SETTINGS_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data }));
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
    // Back online after an offline/API-down start: re-verify so the
    // force-update gate can apply to a below-latest build.
    const onOnline = () => refreshSettings().catch(() => {});
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo(
    () => ({
      settings,
      settingsVerified,
      loading,
      setSettings,
      refreshSettings
    }),
    [loading, settings, settingsVerified]
  );

  return <StoreSettingsContext.Provider value={value}>{children}</StoreSettingsContext.Provider>;
}

export function useStoreSettings() {
  return useContext(StoreSettingsContext);
}
