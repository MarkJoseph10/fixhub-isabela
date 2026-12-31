import { BarChart3, Boxes, Palette, RefreshCcw, Settings2, ShoppingBag, Sparkles, Users } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import api from "../../api/client";
import StatsCard from "../../components/admin/StatsCard";
import LoadingScreen from "../../components/common/LoadingScreen";
import OrderStatusBadge from "../../components/common/OrderStatusBadge";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { peso } from "../../utils/commerce";
import { resolveMediaUrl } from "../../utils/media";
import AdminPageNav from "../../components/admin/AdminPageNav";

function getPeriodKey(mode) {
  const current = new Date();

  if (mode === "month") {
    return `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, "0")}`;
  }

  if (mode === "week") {
    const workingDate = new Date(Date.UTC(current.getFullYear(), current.getMonth(), current.getDate()));
    const dayNumber = workingDate.getUTCDay() || 7;
    workingDate.setUTCDate(workingDate.getUTCDate() + 4 - dayNumber);
    const yearStart = new Date(Date.UTC(workingDate.getUTCFullYear(), 0, 1));
    const weekNumber = Math.ceil((((workingDate - yearStart) / 86400000) + 1) / 7);

    return `${workingDate.getUTCFullYear()}-W${String(weekNumber).padStart(2, "0")}`;
  }

  return `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, "0")}-${String(current.getDate()).padStart(2, "0")}`;
}

function getSeriesValue(series, mode) {
  const match = (series || []).find((item) => item.label === getPeriodKey(mode));
  return Number(match?.value || 0);
}

function formatSeriesLabel(label) {
  if (!label) {
    return "";
  }

  if (label.includes("-W")) {
    const [year, week] = label.split("-W");
    return `${week}/${year.slice(-2)}`;
  }

  if (label.length === 7) {
    const [year, month] = label.split("-");
    return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString("en-PH", {
      month: "short"
    });
  }

  return new Date(label).toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric"
  });
}

function SectionCard({ eyebrow, title, description, children }) {
  const isNativeApp = Capacitor.isNativePlatform();

  return (
    <section className={`glass-panel shadow-ambient ${isNativeApp ? "rounded-[22px] p-4" : "rounded-[32px] p-5 sm:p-6"}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-slate-400">{eyebrow}</p>
          <h2 className={`font-semibold text-white ${isNativeApp ? "mt-1.5 text-xl" : "mt-2 text-2xl"}`}>{title}</h2>
        </div>
        {description ? <p className={`max-w-xl text-slate-400 ${isNativeApp ? "text-[12px] leading-5" : "text-sm"}`}>{description}</p> : null}
      </div>
      <div className={isNativeApp ? "mt-4" : "mt-6"}>{children}</div>
    </section>
  );
}

function QuickLink({ to, icon: Icon, title, caption, tone = "brand" }) {
  const isNativeApp = Capacitor.isNativePlatform();
  const toneClass =
    tone === "cyan"
      ? "from-cyan-500/20 to-brand-500/10"
      : tone === "emerald"
        ? "from-emerald-500/20 to-cyan-400/10"
        : "from-brand-500/20 to-orange-400/10";

  return (
    <Link
      to={to}
      className={`border border-white/10 bg-white/5 transition duration-300 hover:-translate-y-1 hover:bg-white/10 ${
        isNativeApp ? "rounded-[20px] p-3" : "rounded-[28px] p-4"
      }`}
    >
      <div className={`flex items-center justify-center bg-gradient-to-br ${toneClass} text-brand-50 ${isNativeApp ? "h-9 w-9 rounded-[16px]" : "h-11 w-11 rounded-2xl"}`}>
        <Icon size={isNativeApp ? 16 : 18} />
      </div>
      <p className={`font-semibold text-white ${isNativeApp ? "mt-3 text-sm" : "mt-4"}`}>{title}</p>
      <p className={`text-slate-400 ${isNativeApp ? "mt-1 text-[12px] leading-5" : "mt-1 text-sm"}`}>{caption}</p>
    </Link>
  );
}

function RevenueChart({ title, series, accentClass }) {
  const maxValue = Math.max(...(series || []).map((item) => Number(item.value || 0)), 1);

  return (
    <div className="rounded-[28px] border border-white/10 bg-white/5 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-slate-500">Revenue trend</p>
          <h3 className="mt-2 text-lg font-semibold text-white">{title}</h3>
        </div>
        <div className="rounded-full border border-white/10 bg-slate-950/30 px-3 py-1 text-xs text-slate-300">
          {(series || []).length} points
        </div>
      </div>
      <div className="mt-6 grid h-44 grid-cols-[repeat(auto-fit,minmax(0,1fr))] items-end gap-3">
        {(series || []).map((item, index) => {
          const height = `${Math.max(16, (Number(item.value || 0) / maxValue) * 100)}%`;

          return (
            <motion.div
              key={item.label}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.04 }}
              className="flex min-w-0 flex-col items-center gap-3"
            >
              <div className="text-[11px] text-slate-400">{peso(item.value)}</div>
              <div className="flex h-28 w-full items-end">
                <div className={`w-full rounded-t-3xl bg-gradient-to-t ${accentClass}`} style={{ height }} />
              </div>
              <div className="text-[11px] text-slate-500">{formatSeriesLabel(item.label)}</div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

function StatusMixCard({ ordersByStatus = [], totalOrders = 0 }) {
  return (
    <div className="rounded-[28px] border border-white/10 bg-white/5 p-4">
      <p className="text-xs uppercase tracking-[0.28em] text-slate-500">Order status mix</p>
      <h3 className="mt-2 text-lg font-semibold text-white">Live fulfillment pulse</h3>
      <div className="mt-5 space-y-3">
        {ordersByStatus.length ? (
          ordersByStatus.map((item) => {
            const percent = totalOrders ? (Number(item.count || 0) / totalOrders) * 100 : 0;

            return (
              <div key={item._id} className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <OrderStatusBadge status={item._id} />
                  <span className="text-sm text-slate-300">{item.count}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-900/70">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${percent}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-brand-500 via-cyan-400 to-emerald-400"
                  />
                </div>
              </div>
            );
          })
        ) : (
          <div className="rounded-2xl border border-dashed border-white/10 px-4 py-6 text-sm text-slate-400">
            No order statuses yet. This panel will update once orders start moving.
          </div>
        )}
      </div>
    </div>
  );
}

// Phase 6 growth: copy-only FB captions (MJ pattern), first-listing
// checklist, share links, and real repair stats. Nothing auto-posts.
function GrowthSection({ view = "captions" }) {
  const [service, setService] = useState("lcd replacement");
  const [device, setDevice] = useState("");
  const [copied, setCopied] = useState("");
  const [checked, setChecked] = useState({});
  const [repairStats, setRepairStats] = useState(null);
  const [statsError, setStatsError] = useState("");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const doneLine = device.trim() ? `${service.trim() || "repair"} done - ${device.trim()}` : `${service.trim() || "repair"} done`;
  const templates = [
    { key: "repair_done", label: "Repair done", text: `${doneLine}\npm lang sa mga magpapagawa\nAurora, Isabela` },
    { key: "before_after", label: "Before / after (only with customer consent)", text: `${doneLine}\nbefore and after\npm lang sa mga magpapagawa\nAurora, Isabela` },
    { key: "booking_open", label: "Booking open", text: "open po tayo for repair booking\nphone / laptop / pc - parts replacement, os install, custom pc build\npm lang sa mga magpapagawa\nAurora, Isabela" },
    { key: "estimate", label: "Estimate / check-up", text: "may sira phone, laptop, o pc niyo?\npm niyo model at issue para ma-check\nfinal price confirmed after check-up, bago simulan\nAurora, Isabela" }
  ];
  const shareLinks = [
    { key: "booking", label: "Repair booking", url: `${origin}/?book=1` },
    { key: "track", label: "Track repair", url: `${origin}/track-repair` },
    { key: "estimate", label: "Estimate calculator", url: `${origin}/estimate` },
    { key: "queue", label: "Walk-in queue", url: `${origin}/queue` },
    { key: "bidding", label: "Phone bidding", url: `${origin}/bidding` }
  ];
  const checklist = [
    "Exact model and variant confirmed from the actual unit (not a sample photo)",
    "Real photos of the actual unit, including any visible defect",
    "Defects and repair history written honestly in the listing",
    "Starting bid and end date/time set by admin (no buy-now)",
    "Contact and meetup/pickup area (Aurora, Isabela) stated",
    "Bogus-bid rule checked: winner contact verified before marking sold"
  ];

  useEffect(() => {
    api.get("/repairs/admin/costing-summary")
      .then(({ data }) => setRepairStats(data.stats || null))
      .catch(() => setStatsError("Repair stats could not load right now."));
  }, []);

  async function copyText(key, text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
    } catch {
      setCopied("");
    }
  }

  return (
    <SectionCard eyebrow="Growth" title={view === "links" ? "Share links" : view === "checklist" ? "First listing checklist and stats" : "Facebook post templates"} description="Copy-only templates in your caption pattern. Nothing is auto-posted; paste into Facebook yourself.">
      {view === "captions" ? (
      <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="min-w-0 text-sm text-slate-300">Service done
          <input value={service} onChange={(e) => setService(e.target.value)} className="mt-1 w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none" placeholder="lcd replacement" />
        </label>
        <label className="min-w-0 text-sm text-slate-300">Device (optional)
          <input value={device} onChange={(e) => setDevice(e.target.value)} className="mt-1 w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none" placeholder="Infinix Smart 8" />
        </label>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {templates.map((item) => (
          <article key={item.key} className="min-w-0 rounded-[24px] border border-white/10 bg-white/5 p-4">
            <p className="text-sm font-semibold text-white">{item.label}</p>
            <pre className="mt-2 whitespace-pre-wrap break-all text-sm text-slate-300">{item.text}</pre>
            <button type="button" onClick={() => copyText(item.key, item.text)} className="mt-3 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white">
              {copied === item.key ? "Copied" : "Copy caption"}
            </button>
          </article>
        ))}
      </div>
      </>
      ) : null}
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {view === "links" ? (
        <article className="min-w-0 rounded-[24px] border border-white/10 bg-white/5 p-4">
          <p className="font-semibold text-white">Share links</p>
          <div className="mt-3 grid gap-2">
            {shareLinks.map((link) => (
              <button key={link.key} type="button" onClick={() => copyText(link.key, link.url)} className="rounded-2xl border border-white/10 bg-slate-950/25 px-3 py-2 text-left text-sm text-slate-200">
                {copied === link.key ? "Copied - " : ""}{link.label}: <span className="text-slate-400">{link.url}</span>
              </button>
            ))}
          </div>
        </article>
        ) : null}
        {view === "checklist" ? (
        <>
        <article className="rounded-[24px] border border-white/10 bg-white/5 p-4">
          <p className="font-semibold text-white">First bidding listing checklist</p>
          <div className="mt-3 grid gap-2">
            {checklist.map((item) => (
              <label key={item} className="flex cursor-pointer items-start gap-2 text-sm text-slate-300">
                <input type="checkbox" checked={Boolean(checked[item])} onChange={(e) => setChecked((c) => ({ ...c, [item]: e.target.checked }))} className="mt-1 h-4 w-4" />
                {item}
              </label>
            ))}
          </div>
        </article>
        <article className="rounded-[24px] border border-white/10 bg-white/5 p-4">
          <p className="font-semibold text-white">Repair stats (real records)</p>
          {statsError ? <p className="mt-3 text-sm text-rose-200">{statsError}</p> : repairStats ? (
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-slate-400">Total repairs</dt><dd className="text-white">{repairStats.totalRepairs}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Completed</dt><dd className="text-white">{repairStats.completed}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Paid repairs</dt><dd className="text-white">{repairStats.paidRepairs}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Revenue paid</dt><dd className="text-white">{peso(repairStats.revenuePaid)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Profit</dt><dd className="text-white">{peso(repairStats.profit)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Active warranty</dt><dd className="text-white">{repairStats.activeWarranty}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">Testimonials</dt><dd className="text-white">{repairStats.testimonials}</dd></div>
            </dl>
          ) : <p className="mt-3 text-sm text-slate-400">Loading repair stats...</p>}
        </article>
        </>
        ) : null}
      </div>
    </SectionCard>
  );
}

// Phase 6 (Dec 31, 2026): the old marketplace dashboard (orders,
// products, /stats) is gone. This page is now the Growth workspace:
// copy-only Facebook templates, share links, first-listing checklist,
// and real repair stats. No fake numbers, nothing auto-posts.
export default function DashboardPage({ view = "captions" }) {
  const isNativeApp = Capacitor.isNativePlatform();
  const { settings } = useStoreSettings();
  return (
    <div className={`pb-8 ${isNativeApp ? "native-screen-stack space-y-4" : "space-y-6"}`}>
      <div>
        <p className="text-sm uppercase tracking-[0.3em] text-slate-400">Admin growth</p>
        <h1 className={`font-semibold text-white ${isNativeApp ? "native-tight-heading mt-1.5" : "mt-2 text-4xl"}`}>
          Grow {settings.storeName}
        </h1>
        <p className="mt-2 text-sm text-slate-400">
          Copy a caption, paste it on the Facebook Page yourself, and share the booking or bidding link. Nothing here posts automatically.
        </p>
      </div>
      <AdminPageNav ariaLabel="Growth pages" items={[
        { to: "/admin/growth", label: "FB captions", end: true },
        { to: "/admin/growth/links", label: "Share links" },
        { to: "/admin/growth/checklist", label: "Checklist / Stats" }
      ]} />
      <GrowthSection view={view} />
    </div>
  );
}
