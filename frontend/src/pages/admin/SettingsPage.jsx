import { useEffect, useState } from "react";
import { Bell, CreditCard, LoaderCircle, Palette, Save, ShieldCheck, Store } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { useNotifications } from "../../context/NotificationContext";
import { Link } from "react-router-dom";
import AdminPageNav from "../../components/admin/AdminPageNav";
import api from "../../api/client";
import LoadingScreen from "../../components/common/LoadingScreen";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { ThemeGrid } from "../../components/layout/ThemePicker";
import MediaPicker from "../../components/common/MediaPicker";
import { useTheme } from "../../context/ThemeContext";

// Phase 2 repair-only admin settings: shop name, public copy, Facebook
// Page link, and GCash details for repair payment. Shop operations
// (shipping, promos, installments, sales reset) are gone from the UI;
// their stored values are left untouched in the database.
const inputClass =
  "w-full rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none transition focus:border-brand-500/60";
const labelClass = "mb-1.5 block text-sm font-medium text-slate-200";

export default function SettingsPage({ section = "menu" }) {
  const { setSettings, refreshSettings } = useStoreSettings();
  const { theme, isDark, toggleMode } = useTheme();
  const { browserAlertsEnabled, browserAlertPermission, enableBrowserAlerts, disableBrowserAlerts } = useNotifications();
  const isNativeApp = Capacitor.isNativePlatform();
  const firebasePushConfigured = import.meta.env.VITE_FIREBASE_PUSH_CONFIGURED === "true";
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({
    storeName: "",
    announcement: "",
    heroTitle: "",
    heroDescription: "",
    facebook: "",
    location: "",
    addressLine: "",
    hours: "",
    contactNumber: "",
    messengerUrl: "",
    supportEmail: "",
    warrantyDays: "",
    warrantyPolicyText: "",
    priceNote: "",
    showGcashPublicly: false,
    gcashAccountName: "",
    gcashNumber: "",
    seoTitle: "",
    seoDescription: "",
    androidLatestVersion: "",
    androidMinimumVersion: "",
    androidUpdateMessage: ""
  });
  // Shop pictures are added with buttons only; stored URLs stay
  // internal and are never shown as editable fields.
  const [shopMedia, setShopMedia] = useState(null);
  const [mediaBusyKeys, setMediaBusyKeys] = useState({});
  const mediaBusy = Object.values(mediaBusyKeys).some(Boolean);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/settings")
      .then(({ data }) => {
        if (cancelled) return;
        setForm({
          storeName: data.storeName || "",
          announcement: data.content?.announcement || "",
          heroTitle: data.content?.heroTitle || "",
          heroDescription: data.content?.heroDescription || "",
          facebook: data.socialLinks?.facebook || "",
          location: data.shop?.location ?? "Aurora, Isabela",
          addressLine: data.shop?.addressLine || "",
          hours: data.shop?.hours || "",
          contactNumber: data.shop?.contactNumber || "",
          messengerUrl: data.shop?.messengerUrl ?? "",
          supportEmail: data.shop?.supportEmail || "",
          warrantyDays: data.shop?.warrantyDays ?? "",
          warrantyPolicyText: data.shop?.warrantyPolicyText || "",
          priceNote: data.shop?.priceNote || "",
          showGcashPublicly: data.shop?.showGcashPublicly === true,
          gcashAccountName: data.paymentDetails?.gcash?.accountName || "",
          gcashNumber: data.paymentDetails?.gcash?.number || "",
          seoTitle: data.seo?.title || "",
          seoDescription: data.seo?.description || "",
          androidLatestVersion: data.mobileApp?.androidLatestVersion || "",
          androidMinimumVersion: data.mobileApp?.androidMinimumVersion || "",
          androidUpdateMessage: data.mobileApp?.androidUpdateMessage || ""
        });
        setShopMedia({
          logo: { url: data.logo?.url || "", alt: data.logo?.alt || "" },
          banner: { url: data.banner?.url || "", alt: data.banner?.alt || "" },
          heroImage: { url: data.heroImage?.url || "", alt: data.heroImage?.alt || "" },
          backgroundImage: { url: data.backgroundImage?.url || "", alt: data.backgroundImage?.alt || "" }
        });
      })
      .catch((requestError) => {
        if (!cancelled) {
          setLoadFailed(true);
          setError(requestError.response?.data?.message || "Unable to load settings.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function update(field, value) {
    setForm((current) => {
      // Force policy: minimum defaults to and follows the latest
      // version, so below-latest phones are always blocked (no Later).
      if (field === "androidLatestVersion") {
        return { ...current, androidLatestVersion: value, androidMinimumVersion: value };
      }
      return { ...current, [field]: value };
    });
  }

  const versionPattern = /^\d+(\.\d+){0,3}$/;
  const latestTrimmed = form.androidLatestVersion.trim();
  const minimumTrimmed = form.androidMinimumVersion.trim();
  const compareVersionText = (a, b) => {
    const pa = a.split(".").map(Number);
    const pb = b.split(".").map(Number);
    for (let i = 0; i < 4; i += 1) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
  };
  const minimumBelowLatest =
    versionPattern.test(latestTrimmed) &&
    versionPattern.test(minimumTrimmed) &&
    compareVersionText(minimumTrimmed, latestTrimmed) < 0;
  const minimumAboveLatest =
    versionPattern.test(latestTrimmed) &&
    versionPattern.test(minimumTrimmed) &&
    compareVersionText(minimumTrimmed, latestTrimmed) > 0;

  async function handleSubmit(event) {
    event.preventDefault();
    if (latestTrimmed && !versionPattern.test(latestTrimmed)) {
      setError("Latest version must look like 1.2.7");
      return;
    }
    if (minimumTrimmed && !versionPattern.test(minimumTrimmed)) {
      setError("Minimum supported version must look like 1.2.7");
      return;
    }
    if (minimumAboveLatest) {
      setError("Minimum supported version cannot be higher than the latest version");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const { data } = await api.put("/settings", {
        storeName: form.storeName,
        content: {
          announcement: form.announcement,
          heroTitle: form.heroTitle,
          heroDescription: form.heroDescription
        },
        socialLinks: { facebook: form.facebook.trim() },
        shop: {
          location: form.location,
          addressLine: form.addressLine,
          hours: form.hours,
          contactNumber: form.contactNumber,
          messengerUrl: form.messengerUrl.trim(),
          supportEmail: form.supportEmail.trim(),
          warrantyDays: form.warrantyDays === "" ? null : Number(form.warrantyDays),
          warrantyPolicyText: form.warrantyPolicyText,
          priceNote: form.priceNote,
          showGcashPublicly: form.showGcashPublicly
        },
        paymentDetails: {
          gcash: { accountName: form.gcashAccountName, number: form.gcashNumber }
        },
        seo: { title: form.seoTitle, description: form.seoDescription },
        mobileApp: {
          androidLatestVersion: latestTrimmed,
          // Minimum always equals latest on save (force policy); the
          // server enforces the same, this just keeps the form honest.
          androidMinimumVersion: latestTrimmed || minimumTrimmed,
          androidUpdateMessage: form.androidUpdateMessage.trim()
        },
        ...(shopMedia
          ? {
              logo: shopMedia.logo,
              banner: shopMedia.banner,
              heroImage: shopMedia.heroImage,
              backgroundImage: shopMedia.backgroundImage
            }
          : {})
      });
      if (data?.settings) setSettings(data.settings);
      // Re-read the public payload so shop/GCash visibility matches
      // what customers see; keep the saved admin shape if it fails.
      refreshSettings().catch(() => {});
      setMessage("Settings saved.");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to save settings.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <LoadingScreen label="Loading settings..." />;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Admin settings</p>
        <h1 className="mt-2 text-3xl font-semibold text-white">
          {section === "shop" ? "Shop settings" : section === "payment" ? "Payment settings" : section === "warranty" ? "Warranty settings" : section === "app" ? "App settings" : "Settings"}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
          {section === "menu"
            ? "Pick one group. Each opens its own page, so you only see the fields for that job."
            : "Blank fields stay hidden on public pages. Nothing is invented for you."}
        </p>
      </div>

      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300/20 bg-rose-400/10 p-4 text-sm text-rose-50">
          <span>{error}{loadFailed ? " Saving is disabled so blank fields cannot overwrite your settings." : ""}</span>
          {loadFailed ? (
            <button type="button" onClick={() => window.location.reload()} className="fx-btn-ghost !px-4 !py-2">Retry</button>
          ) : null}
        </div>
      ) : null}
      {message ? (
        <div className="rounded-2xl border border-emerald-300/20 bg-emerald-400/10 p-4 text-sm text-emerald-50">{message}</div>
      ) : null}

      {section === "menu" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { to: "/admin/settings/shop", label: "Shop", caption: "Name, Facebook, address, hours, contact", icon: Store },
            { to: "/admin/settings/payment", label: "Payment", caption: "GCash details and price note", icon: CreditCard },
            { to: "/admin/settings/warranty", label: "Warranty", caption: "Warranty days and policy text", icon: ShieldCheck },
            { to: "/admin/settings/app", label: "App", caption: "Theme, public page copy, SEO", icon: Palette }
          ].map(({ to, label, caption, icon: Icon }) => (
            <Link key={to} to={to} className="fx-card flex min-h-[76px] items-center gap-4 rounded-[24px] p-4 transition hover:bg-white/10">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-brand-500/15 text-white"><Icon size={20} /></span>
              <span><span className="block font-bold text-white">{label}</span><span className="mt-0.5 block text-sm text-slate-400">{caption}</span></span>
            </Link>
          ))}
        </div>
      ) : (
        <AdminPageNav backTo="/admin/settings" backLabel="Settings" ariaLabel="Settings pages" items={[
          { to: "/admin/settings/shop", label: "Shop" },
          { to: "/admin/settings/payment", label: "Payment" },
          { to: "/admin/settings/warranty", label: "Warranty" },
          { to: "/admin/settings/app", label: "App" }
        ]} />
      )}

      {section === "app" ? (
      <section className="fx-card rounded-[28px] p-5 sm:p-6" aria-label="Appearance">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="fx-eyebrow">Appearance</p>
            <h2 className="mt-1 text-xl font-bold">Theme: {theme.name} ({isDark ? "dark" : "light"})</h2>
            <p className="fx-dim mt-1 text-sm">Saved on this device and applied to every page, public and admin.</p>
          </div>
          <button type="button" onClick={toggleMode} className="fx-chip-btn">
            Switch to {isDark ? "light" : "dark"} mode
          </button>
        </div>
        <div className="mt-4 max-w-xl">
          <ThemeGrid />
        </div>
      </section>
      ) : null}

      {section === "app" ? (
      <section className="fx-card rounded-[28px] p-5 sm:p-6" aria-label="Notifications status">
        <p className="fx-eyebrow">Notifications</p>
        <h2 className="mt-1 inline-flex items-center gap-2 text-xl font-bold"><Bell size={19} /> Chat and booking alerts</h2>
        <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-300">
          <li><strong className="text-white">In-app alerts: on.</strong> New bookings, customer chats, and pictures pop up in the app with unread badges on Messages and Alerts.</li>
          <li>
            <strong className="text-white">Browser alerts: {browserAlertPermission === "unsupported" ? "not supported on this browser" : browserAlertsEnabled ? "on" : "off"}.</strong>{" "}
            {isNativeApp
              ? "In the Android app, alerts show while the app is open."
              : "On the website, allow browser alerts so new chats notify you even when the tab is in the background."}
          </li>
          <li>
            <strong className="text-white">Phone push when the app is closed: {firebasePushConfigured ? "configured in this build" : "not set up yet"}.</strong>{" "}
            {firebasePushConfigured
              ? "Allow notifications on the phone when asked."
              : "This needs Firebase: create a Firebase project, add the Android app, download google-services.json into the app build, and add the Firebase service account to the server. Until then, keep the app or website open for instant alerts; unread badges catch up on open."}
          </li>
        </ul>
        {!isNativeApp && browserAlertPermission !== "unsupported" ? (
          <button
            type="button"
            onClick={() => (browserAlertsEnabled ? disableBrowserAlerts() : enableBrowserAlerts().catch(() => {}))}
            className="mt-4 inline-flex min-h-[48px] items-center gap-2 rounded-full bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white"
          >
            <Bell size={15} /> {browserAlertsEnabled ? "Turn off browser alerts" : "Enable browser alerts"}
          </button>
        ) : null}
      </section>
      ) : null}

      {section !== "menu" ? (
      <form onSubmit={handleSubmit} className="fx-card space-y-6 rounded-[28px] p-5 sm:p-6">
        {section === "shop" ? (
        <>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="settings-store-name" className={labelClass}>Shop name</label>
            <input id="settings-store-name" value={form.storeName} onChange={(e) => update("storeName", e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="settings-facebook" className={labelClass}>Facebook Page URL</label>
            <input id="settings-facebook" value={form.facebook} onChange={(e) => update("facebook", e.target.value)} className={inputClass} placeholder="https://www.facebook.com/FixHubIsabela" inputMode="url" />
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="settings-location" className={labelClass}>Location</label>
            <input id="settings-location" value={form.location} onChange={(e) => update("location", e.target.value)} className={inputClass} placeholder="Aurora, Isabela" />
          </div>
          <div>
            <label htmlFor="settings-address" className={labelClass}>Address line (optional, shown only if set)</label>
            <input id="settings-address" value={form.addressLine} onChange={(e) => update("addressLine", e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="settings-hours" className={labelClass}>Shop hours (optional, shown only if set)</label>
            <input id="settings-hours" value={form.hours} onChange={(e) => update("hours", e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="settings-contact-number" className={labelClass}>Contact number (optional, shown only if set)</label>
            <input id="settings-contact-number" value={form.contactNumber} onChange={(e) => update("contactNumber", e.target.value)} className={inputClass} inputMode="tel" autoComplete="off" />
          </div>
          <div>
            <label htmlFor="settings-messenger" className={labelClass}>Messenger link</label>
            <input id="settings-messenger" value={form.messengerUrl} onChange={(e) => update("messengerUrl", e.target.value)} className={inputClass} placeholder="https://m.me/FixHubIsabela" inputMode="url" />
          </div>
          <div>
            <label htmlFor="settings-support-email" className={labelClass}>Support email (optional, shown only if set)</label>
            <input id="settings-support-email" value={form.supportEmail} onChange={(e) => update("supportEmail", e.target.value)} className={inputClass} type="email" autoComplete="off" />
          </div>
        </div>
        </>
        ) : null}
        {section === "warranty" ? (
          <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="settings-warranty-days" className={labelClass}>Warranty length (days, blank = confirmed before repair)</label>
            <input id="settings-warranty-days" value={form.warrantyDays} onChange={(e) => update("warrantyDays", e.target.value)} className={inputClass} type="number" min="1" step="1" inputMode="numeric" />
          </div>
          </div>
        ) : null}
        {section === "warranty" ? (
        <div>
          <label htmlFor="settings-warranty-policy" className={labelClass}>Warranty policy text (optional)</label>
          <textarea id="settings-warranty-policy" rows={3} value={form.warrantyPolicyText} onChange={(e) => update("warrantyPolicyText", e.target.value)} className={`${inputClass} resize-y`} />
        </div>
        ) : null}
        {section === "app" ? (
        <>
        <div>
          <label htmlFor="settings-announcement" className={labelClass}>Announcement</label>
          <input id="settings-announcement" value={form.announcement} onChange={(e) => update("announcement", e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="settings-hero-title" className={labelClass}>Public page headline</label>
          <input id="settings-hero-title" value={form.heroTitle} onChange={(e) => update("heroTitle", e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="settings-hero-description" className={labelClass}>Public page description</label>
          <textarea id="settings-hero-description" rows={3} value={form.heroDescription} onChange={(e) => update("heroDescription", e.target.value)} className={`${inputClass} resize-y`} />
        </div>
        </>
        ) : null}
        {section === "payment" ? (
        <>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="settings-price-note" className={labelClass}>Price note (optional)</label>
            <input id="settings-price-note" value={form.priceNote} onChange={(e) => update("priceNote", e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="settings-gcash-name" className={labelClass}>GCash account name</label>
            <input id="settings-gcash-name" value={form.gcashAccountName} onChange={(e) => update("gcashAccountName", e.target.value)} className={inputClass} autoComplete="off" />
          </div>
          <div>
            <label htmlFor="settings-gcash-number" className={labelClass}>GCash number</label>
            <input id="settings-gcash-number" value={form.gcashNumber} onChange={(e) => update("gcashNumber", e.target.value)} className={inputClass} placeholder="09xx xxx xxxx" autoComplete="off" inputMode="tel" />
          </div>
        </div>
        <label className="flex items-start gap-3 text-sm text-slate-200">
          <input
            type="checkbox"
            checked={form.showGcashPublicly}
            onChange={(e) => update("showGcashPublicly", e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <span>
            Show GCash name and number on public pages.
            <span className="block text-slate-400">Off by default. Customers only see it when this is on and the GCash details above are set.</span>
          </span>
        </label>
        </>
        ) : null}
        {section === "app" && shopMedia ? (
        <details className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-white">Shop pictures</summary>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            Tap Add picture or Take photo, then Save settings. Remove a picture to go back to the default look.
          </p>
          <div className="mt-4 grid gap-5 md:grid-cols-2">
            {[
              ["logo", "Shop logo", "Shown in the header and admin."],
              ["banner", "Shop banner", "Wide picture for the shop front."],
              ["heroImage", "Home page picture", "Main picture on the public home page."],
              ["backgroundImage", "Background picture", "Soft background photo behind the pages."]
            ].map(([key, label, help]) => (
              <MediaPicker
                key={key}
                label={label}
                help={help}
                pictures={shopMedia[key].url ? [shopMedia[key]] : []}
                onPicturesChange={(pictures) =>
                  setShopMedia((current) => ({
                    ...current,
                    [key]: pictures[0] ? { url: pictures[0].url, alt: pictures[0].alt || current[key].alt } : { url: "", alt: current[key].alt }
                  }))
                }
                maxPictures={1}
                pictureAlt={shopMedia[key].alt}
                onBusyChange={(busy) => setMediaBusyKeys((current) => ({ ...current, [key]: busy }))}
              />
            ))}
          </div>
        </details>
        ) : null}
        {section === "app" ? (
        <fieldset className="rounded-2xl border border-amber-300/20 bg-amber-400/5 p-4">
          <legend className="px-1 text-sm font-bold text-white">Android app update gate</legend>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label htmlFor="settings-android-latest" className={labelClass}>Latest version</label>
              <input id="settings-android-latest" value={form.androidLatestVersion} onChange={(e) => update("androidLatestVersion", e.target.value)} className={inputClass} placeholder="e.g. 1.2.7" inputMode="decimal" autoComplete="off" />
            </div>
            <div>
              <label htmlFor="settings-android-minimum" className={labelClass}>Minimum supported version</label>
              <input id="settings-android-minimum" value={form.androidMinimumVersion} onChange={(e) => update("androidMinimumVersion", e.target.value)} className={inputClass} placeholder="Same as latest" inputMode="decimal" autoComplete="off" />
            </div>
          </div>
          <div className="mt-4">
            <label htmlFor="settings-android-message" className={labelClass}>Update message (optional)</label>
            <input id="settings-android-message" value={form.androidUpdateMessage} onChange={(e) => update("androidUpdateMessage", e.target.value)} className={inputClass} placeholder="Shown on the update popup" />
          </div>
          {minimumBelowLatest ? (
            <p className="mt-3 text-xs font-semibold leading-5 text-amber-200">
              Minimum is below the latest version. It will be raised to {latestTrimmed} on
              save: below-latest phones are always force-updated, there is no Later option.
            </p>
          ) : null}
          {minimumAboveLatest ? (
            <p className="mt-3 text-xs font-semibold leading-5 text-rose-200">
              Minimum cannot be higher than the latest version. Fix it before saving.
            </p>
          ) : null}
          <p className="mt-3 text-xs leading-5 text-amber-100/90">
            Warning: EVERY phone below the latest version gets a blocking
            “Update required” popup - Update only, or Back to exit. There is no
            Later button. The minimum always equals the latest version. Update
            downloads inside the app with progress, then Install opens the Android
            installer. Back exits only before the download starts; older builds
            with the broken external-browser Update button need one manual
            download first. Raise the latest version only after the new APK is
            ready to download.
          </p>
        </fieldset>
        ) : null}
        {section === "app" ? (
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="settings-seo-title" className={labelClass}>Page title (SEO)</label>
            <input id="settings-seo-title" value={form.seoTitle} onChange={(e) => update("seoTitle", e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="settings-seo-description" className={labelClass}>Page description (SEO)</label>
            <input id="settings-seo-description" value={form.seoDescription} onChange={(e) => update("seoDescription", e.target.value)} className={inputClass} />
          </div>
        </div>
        ) : null}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || loadFailed || mediaBusy}
            className="inline-flex items-center gap-2 rounded-full bg-brand-500 px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving || mediaBusy ? <LoaderCircle size={16} className="animate-spin" /> : <Save size={16} />}
            {mediaBusy ? "Uploading picture..." : "Save settings"}
          </button>
        </div>
      </form>
      ) : null}
    </div>
  );
}
