import { useEffect, useState } from "react";
import { LoaderCircle, Save } from "lucide-react";
import api from "../../api/client";
import LoadingScreen from "../../components/common/LoadingScreen";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { ThemeGrid } from "../../components/layout/ThemePicker";
import { useTheme } from "../../context/ThemeContext";

// Phase 2 repair-only admin settings: shop name, public copy, Facebook
// Page link, and GCash details for repair payment. Shop operations
// (shipping, promos, installments, sales reset) are gone from the UI;
// their stored values are left untouched in the database.
const inputClass =
  "w-full rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none transition focus:border-brand-500/60";
const labelClass = "mb-1.5 block text-sm font-medium text-slate-200";

export default function SettingsPage() {
  const { setSettings } = useStoreSettings();
  const { theme, isDark, toggleMode } = useTheme();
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
    gcashAccountName: "",
    gcashNumber: "",
    seoTitle: "",
    seoDescription: ""
  });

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
          gcashAccountName: data.paymentDetails?.gcash?.accountName || "",
          gcashNumber: data.paymentDetails?.gcash?.number || "",
          seoTitle: data.seo?.title || "",
          seoDescription: data.seo?.description || ""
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
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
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
        paymentDetails: {
          gcash: { accountName: form.gcashAccountName, number: form.gcashNumber }
        },
        seo: { title: form.seoTitle, description: form.seoDescription }
      });
      if (data?.settings) setSettings(data.settings);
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
        <h1 className="mt-2 text-3xl font-semibold text-white">Repair shop settings</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
          Public page copy, Facebook Page link, and GCash details for repair payment.
          The Facebook button on the public page only appears when a real Page URL is set here.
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

      <form onSubmit={handleSubmit} className="fx-card space-y-6 rounded-[28px] p-5 sm:p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="settings-store-name" className={labelClass}>Shop name</label>
            <input id="settings-store-name" value={form.storeName} onChange={(e) => update("storeName", e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="settings-facebook" className={labelClass}>Facebook Page URL</label>
            <input id="settings-facebook" value={form.facebook} onChange={(e) => update("facebook", e.target.value)} className={inputClass} placeholder="https://www.facebook.com/YourPage" inputMode="url" />
          </div>
        </div>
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
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="settings-gcash-name" className={labelClass}>GCash account name (admin record, not shown publicly)</label>
            <input id="settings-gcash-name" value={form.gcashAccountName} onChange={(e) => update("gcashAccountName", e.target.value)} className={inputClass} autoComplete="off" />
          </div>
          <div>
            <label htmlFor="settings-gcash-number" className={labelClass}>GCash number</label>
            <input id="settings-gcash-number" value={form.gcashNumber} onChange={(e) => update("gcashNumber", e.target.value)} className={inputClass} placeholder="09xx xxx xxxx" autoComplete="off" inputMode="tel" />
          </div>
        </div>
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
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || loadFailed}
            className="inline-flex items-center gap-2 rounded-full bg-brand-500 px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? <LoaderCircle size={16} className="animate-spin" /> : <Save size={16} />}
            Save settings
          </button>
        </div>
      </form>
    </div>
  );
}
