import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Calculator,
  ChevronDown,
  CircleCheck,
  Laptop,
  LoaderCircle,
  MapPin,
  MonitorSmartphone,
  PcCase,
  SearchCheck,
  ShieldCheck,
  Smartphone,
  Ticket,
  Wrench
} from "lucide-react";
import api from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { apiErrorMessage } from "../../utils/apiError";
import { compressImageFiles } from "../../utils/imageCompress";
import ChatPendingAttachments from "../../components/common/ChatPendingAttachments";
import { MediaButtons } from "../../components/common/MediaPicker";
import AuctionCard from "../../components/auction/AuctionCard";
import { loadDeviceToken, loadWatchlist, saveWatchlist, serverOffsetMs } from "../../utils/auctions";
import {
  FALLBACK_REPAIR_SERVICES,
  REPAIR_SCOPE_NOTE,
  groupRepairServices
} from "../../utils/repairServices";

// Phase 2 public repair page. No account needed to read services, book a
// repair request, or track one. No fake social proof or invented
// prices/warranty days: price range and final price are confirmed
// after the unit is checked, warranty details before repair.
const CATEGORY_ICONS = {
  phone: Smartphone,
  laptop: Laptop,
  computer: PcCase,
  software: MonitorSmartphone,
  other: Wrench
};

const STEPS = [
  { title: "Book a repair", short: "Send the model and problem. No account needed.", text: "Send your name, contact number, device model, and the problem. No account needed." },
  { title: "Unit is checked", short: "Price range after check-up.", text: "You get a price range after check-up. The final price is confirmed with you before any repair starts." },
  { title: "Approve, then repair", short: "Repair starts after you approve.", text: "Repair only starts after you approve the final price. Track the status anytime with your request number." },
  { title: "Pick up your unit", short: "Pay on pickup, cash or GCash.", text: "Pay on pickup (cash or GCash). Warranty details are confirmed before repair." }
];

// "What we do" at a glance: short chips, tap opens that Services group.
const WHAT_WE_DO = [
  { label: "Phone LCD & battery", category: "phone" },
  { label: "Charging ports", category: "phone" },
  { label: "Laptop keyboard & SSD", category: "laptop" },
  { label: "Custom PC builds", category: "computer" },
  { label: "Windows / OS install", category: "software" },
  { label: "Data backup", category: "software" }
];

const inputClass =
  "w-full min-w-0 rounded-xl border border-white/10 bg-slate-950/40 px-3 py-2.5 text-sm text-white outline-none transition focus:border-brand-500/60";
const labelClass = "mb-1 block text-xs font-medium text-slate-200";

export default function HomePage() {
  const routerLocation = useLocation();
  const { user, isAdmin } = useAuth();
  const { settings } = useStoreSettings();
  const [services, setServices] = useState(FALLBACK_REPAIR_SERVICES);
  const [shop, setShop] = useState(null);
  const [form, setForm] = useState({
    name: "",
    contactNumber: "",
    deviceType: "phone",
    brand: "",
    model: "",
    serviceLabel: FALLBACK_REPAIR_SERVICES[0].label,
    issueDescription: "",
    preferredDateTime: "",
    pickupMethod: "drop_off"
  });
  const [endingSoon, setEndingSoon] = useState([]);
  const [auctionOffsetMs, setAuctionOffsetMs] = useState(0);
  const [watchlist, setWatchlist] = useState(() => loadWatchlist());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [bookingPhotos, setBookingPhotos] = useState([]);
  const [bookingSubmissionKey, setBookingSubmissionKey] = useState(() => `booking-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const [bookingConfirm, setBookingConfirm] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/repairs/options")
      .then(({ data }) => {
        if (cancelled) return;
        if (Array.isArray(data.services) && data.services.length) {
          setServices(data.services);
        }
        if (data.shop) setShop(data.shop);
      })
      .catch(() => {
        // Offline or sleeping server: the page still shows services and
        // the form; submitting will surface the real error.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Featured ending-soon bidding listings (hidden when none are ending).
  useEffect(() => {
    let cancelled = false;
    api
      .get("/auctions", { params: { status: "ending_soon" } })
      .then(({ data }) => {
        if (cancelled) return;
        setEndingSoon(Array.isArray(data.auctions) ? data.auctions.slice(0, 4) : []);
        setAuctionOffsetMs(serverOffsetMs(data.serverNow));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Stable identity so memoized AuctionCards skip re-renders.
  const toggleWatch = useCallback((auction) => {
    const id = String(auction._id);
    const watching = !loadWatchlist().includes(id);
    setWatchlist((current) => {
      const next = watching ? [...current, id] : current.filter((entry) => entry !== id);
      saveWatchlist(next);
      return next;
    });
    setEndingSoon((current) =>
      current.map((entry) =>
        String(entry._id) === id
          ? { ...entry, watchCount: Math.max(0, (entry.watchCount || 0) + (watching ? 1 : -1)) }
          : entry
      )
    );
    api
      .post(`/auctions/${id}/watch`, { watching, deviceToken: loadDeviceToken() })
      .then(({ data }) => {
        if (typeof data.watchCount === "number") {
          setEndingSoon((current) =>
            current.map((entry) =>
              String(entry._id) === id ? { ...entry, watchCount: data.watchCount } : entry
            )
          );
        }
      })
      .catch(() => {});
  }, []);

  // Book-repair links use /?book=1 (not /#book) so they also work in
  // the APK, where the route itself lives in the hash.
  useEffect(() => {
    const params = new URLSearchParams(routerLocation.search);
    if (params.get("book")) {
      // Estimate handoff: prefill only what the customer already gave
      // (brand/model/device/service picks), never overwrite typed values.
      const brand = (params.get("brand") || "").slice(0, 60);
      const model = (params.get("model") || "").slice(0, 60);
      const deviceType = params.get("deviceType") || "";
      const serviceKey = params.get("serviceKey") || "";
      if (brand || model || deviceType || serviceKey) {
        setForm((current) => {
          const next = { ...current };
          if (brand && !current.brand) next.brand = brand;
          if (model && !current.model) next.model = model;
          if (["phone", "laptop", "desktop", "tablet", "other"].includes(deviceType)) {
            next.deviceType = deviceType;
          }
          const picked = services.find((item) => item.key === serviceKey);
          if (picked) next.serviceLabel = picked.label;
          return next;
        });
      }
      document.getElementById("book")?.scrollIntoView({ behavior: "smooth" });
    }
    // services identity changes once options load; prefill is idempotent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routerLocation.search, services.length]);

  useEffect(() => {
    if (user?.name) {
      setForm((current) => ({ ...current, name: current.name || user.name }));
    }
  }, [user?.name]);

  const facebookUrl = settings.socialLinks?.facebook || "";
  const location = shop?.location || "Aurora, Isabela";
  // Public price/warranty come only from admin settings. Blank fields
  // (MJ has not set exact values yet) show the confirmed-after-check
  // copy; no price or warranty days are invented in code.
  const pricingNote =
    shop?.priceNote ||
    "Price depends on the device model and the part needed. You get a price range after the unit is checked, and the final price is confirmed with you before any repair starts.";
  const warrantyNote =
    shop?.warrantyPolicyText ||
    (shop?.warrantyDays
      ? `${shop.warrantyDays}-day service warranty. Full details are confirmed before repair.`
      : "Warranty details are confirmed before repair.");
  const scopeNote = shop?.scopeNote || REPAIR_SCOPE_NOTE;

  const serviceGroups = useMemo(() => groupRepairServices(services), [services]);

  // Services groups: collapsed rows on phones (tap to expand), all open
  // on desktop so the full list stays clear there.
  const [openGroups, setOpenGroups] = useState(() => new Set());
  useEffect(() => {
    const query = window.matchMedia("(min-width: 1024px)");
    const openAllOnDesktop = () => {
      if (query.matches) {
        setOpenGroups(new Set(serviceGroups.map((group) => group.key)));
      }
    };
    openAllOnDesktop();
    query.addEventListener("change", openAllOnDesktop);
    return () => query.removeEventListener("change", openAllOnDesktop);
    // serviceGroups identity changes only when the service list loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceGroups.length]);

  function setGroupOpen(key, open) {
    setOpenGroups((current) => {
      if (current.has(key) === open) return current;
      const next = new Set(current);
      if (open) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  function openServiceGroup(key) {
    setGroupOpen(key, true);
    document
      .getElementById(`service-group-${key}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setResult(null);
    try {
      const photos = await compressImageFiles(bookingPhotos);
      const formWithKey = { ...form, submissionKey: bookingSubmissionKey };
      const payload = photos.length ? new FormData() : formWithKey;
      if (payload instanceof FormData) {
        Object.entries(formWithKey).forEach(([key, value]) => payload.set(key, value));
        photos.forEach((file) => payload.append("attachments", file));
      }
      if (user && !isAdmin) {
        const { data } = await api.post("/repairs", payload);
        setResult({
          requestNumber: data.repairRequest?.requestNumber || "",
          message: "Repair booking submitted. You can also follow it under My repairs."
        });
      } else {
        const { data } = await api.post("/repairs/public", payload);
        if (data.guestToken && data.requestNumber) {
          window.localStorage.setItem(
            "fixhub-guest-repair",
            JSON.stringify({ token: data.guestToken, requestNumber: data.requestNumber })
          );
        }
        setResult({ requestNumber: data.requestNumber || "", message: data.message });
      }
      setBookingPhotos([]);
      setBookingConfirm(false);
      setBookingSubmissionKey(`booking-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
      setForm((current) => ({ ...current, brand: "", model: "", issueDescription: "", preferredDateTime: "" }));
    } catch (requestError) {
      setError(
apiErrorMessage(requestError, "Your request was not sent. Please check your connection and try again, or message us through the contact page.")
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="page-shell pb-4 pt-2.5 sm:py-6">
      <section className="fx-hero p-3.5 sm:p-6">
        <div className="fx-hero-glow" aria-hidden />
        <div className="relative grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[1.05fr_0.95fr] lg:items-start lg:gap-6">
        <div>
          {/* No second logo here: the app header / web navbar already
              carries the mark, name, and services line. One location
              pill only, so the CTA stays above the fold on phones. */}
          <p className="inline-flex items-center gap-1.5 rounded-full border border-brand-500/30 bg-brand-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-50">
            <MapPin size={13} /> {location}
          </p>
          <h1 className="mt-2.5 text-[1.45rem] font-black leading-[1.15] tracking-tight sm:mt-3 sm:text-4xl sm:leading-[1.08]">
            {settings.content?.heroTitle || "Phone, laptop, and computer repair, checked first before you pay."}
          </h1>
          <p className="mt-2 line-clamp-2 max-w-xl text-sm leading-6 text-slate-300 sm:line-clamp-3">
            {settings.content?.heroDescription ||
              `Phone parts, laptop parts and upgrades, desktop computer parts and custom PC builds, plus Windows/OS and software services, by one technician in ${location}. Send the model and the problem, get the price confirmed after check-up, and approve before any work starts.`}
          </p>
          <div className="mt-3.5 flex gap-2.5 sm:mt-4 sm:flex-wrap sm:gap-3">
            <button
              type="button"
              onClick={() => document.getElementById("book")?.scrollIntoView({ behavior: "smooth" })}
              className="fx-btn-primary min-h-11 flex-1 !px-4 sm:flex-none sm:!px-6"
            >
              <Wrench size={16} /> Book Repair
            </button>
            <Link
              to="/track-repair"
              className="fx-btn-ghost min-h-11 flex-1 !px-4 sm:flex-none sm:!px-6"
            >
              <SearchCheck size={16} /> Track Repair
            </Link>
            {facebookUrl ? (
              <a
                href={facebookUrl}
                target="_blank"
                rel="noreferrer"
                className="fx-btn-ghost inline-flex min-h-11 flex-1 !px-4 sm:flex-none sm:!px-6"
              >
                Facebook Page
              </a>
            ) : null}
          </div>
          {settings.content?.announcement ? (
            <p className="mt-3 rounded-xl border border-brand-500/30 bg-brand-500/10 px-3 py-2 text-xs font-semibold leading-5 text-brand-50 sm:text-sm">
              <span className="line-clamp-2 sm:line-clamp-none">{settings.content.announcement}</span>
            </p>
          ) : null}
          {/* Price, warranty, and scope in one collapsed row instead of
              three tall boxes, so the booking form starts higher. */}
          <details className="fx-accordion mt-3 rounded-xl border border-white/10 bg-white/5">
            <summary className="flex min-h-11 items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-200 sm:text-sm">
              <ShieldCheck size={15} className="fx-acctext shrink-0" />
              <span className="min-w-0 flex-1 truncate">Price confirmed after check-up · warranty confirmed before repair</span>
              <ChevronDown size={16} className="fx-acc-chevron text-slate-400" />
            </summary>
            <div className="space-y-2 border-t border-white/10 px-3 py-2.5 text-xs leading-5 text-slate-300 sm:text-sm sm:leading-6">
              <p><span className="font-semibold text-white">Price:</span> {pricingNote}</p>
              <p><span className="font-semibold text-white">Warranty:</span> {warrantyNote}</p>
              <p>{scopeNote} The final price is confirmed after check-up, before you pay for anything.</p>
            </div>
          </details>
          {/* Desktop only: fills the hero column beside the taller form
              with the four service groups, tap jumps to Services. */}
          <div className="mt-3 hidden grid-cols-2 gap-2.5 lg:grid">
            {serviceGroups.map((group) => {
              const Icon = CATEGORY_ICONS[group.key] || Wrench;
              return (
                <button
                  key={group.key}
                  type="button"
                  onClick={() => document.getElementById("services")?.scrollIntoView({ behavior: "smooth" })}
                  className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-left transition hover:bg-white/10"
                >
                  <Icon size={17} className="fx-acctext shrink-0" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-white">{group.label}</span>
                    <span className="block text-xs text-slate-400">{group.services.length} services</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div id="book" className="fx-card min-w-0 scroll-mt-20 rounded-[20px] p-4 sm:p-5">
          <h2 className="text-xl font-semibold text-white">Book a repair</h2>
          <p className="mt-0.5 text-xs leading-5 text-slate-400 sm:text-sm">
            No account needed. You will get a request number to track your repair.
          </p>

          {result ? (
            <div className="mt-3 rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-4 text-sm leading-6 text-emerald-50">
              <p className="inline-flex items-center gap-2 font-semibold">
                <CircleCheck size={16} /> Request received
              </p>
              <p className="mt-1">{result.message}</p>
              {result.requestNumber ? (
                <p className="mt-2">
                  Request number:{" "}
                  <span className="rounded-lg bg-slate-950/50 px-2 py-1 font-mono font-semibold text-white">
                    {result.requestNumber}
                  </span>
                </p>
              ) : null}
              <p className="mt-2 text-emerald-100/80">
                Save it with your contact number, then use{" "}
                <Link to="/track-repair?chat=1" className="font-semibold underline">
                  Track and chat with FixHub
                </Link>{" "}
                for updates and replies.
              </p>
            </div>
          ) : null}
          {error ? (
            <div className="mt-3 rounded-xl border border-rose-300/20 bg-rose-400/10 p-4 text-sm leading-6 text-rose-50">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-3.5 space-y-3">
            <div className="grid gap-3 [&>*]:min-w-0 sm:grid-cols-2">
              <div>
                <label htmlFor="repair-name" className={labelClass}>Your name</label>
                <input id="repair-name" required value={form.name} onChange={(e) => update("name", e.target.value)} className={inputClass} placeholder="Juan Dela Cruz" autoComplete="name" />
              </div>
              <div>
                <label htmlFor="repair-contact" className={labelClass}>Contact number</label>
                <input id="repair-contact" required value={form.contactNumber} onChange={(e) => update("contactNumber", e.target.value)} className={inputClass} placeholder="09xx xxx xxxx" autoComplete="tel" inputMode="tel" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2.5 [&>*]:min-w-0 sm:gap-3">
              <div>
                <label htmlFor="repair-device" className={labelClass}>Device</label>
                <select id="repair-device" value={form.deviceType} onChange={(e) => update("deviceType", e.target.value)} className={inputClass}>
                  <option value="phone">Phone</option>
                  <option value="laptop">Laptop</option>
                  <option value="computer">Desktop computer</option>
                  <option value="tablet">Tablet</option>
                  <option value="other">Other gadget</option>
                </select>
              </div>
              <div>
                <label htmlFor="repair-brand" className={labelClass}>Brand</label>
                <input id="repair-brand" value={form.brand} onChange={(e) => update("brand", e.target.value)} className={inputClass} placeholder="e.g. Infinix" />
              </div>
              <div>
                <label htmlFor="repair-model" className={labelClass}>Model</label>
                <input id="repair-model" value={form.model} onChange={(e) => update("model", e.target.value)} className={inputClass} placeholder="e.g. Smart 8" />
              </div>
            </div>
            <div className="grid gap-3 [&>*]:min-w-0 sm:grid-cols-2">
              <div>
                <label htmlFor="repair-service" className={labelClass}>Service needed</label>
                <select id="repair-service" value={form.serviceLabel} onChange={(e) => update("serviceLabel", e.target.value)} className={inputClass}>
                  {serviceGroups.map((group) => (
                    <optgroup key={group.key} label={group.label}>
                      {group.services.map((service) => (
                        <option key={service.key || service.label} value={service.label}>{service.label}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="repair-schedule" className={labelClass}>Preferred date and time (optional)</label>
                <input id="repair-schedule" type="datetime-local" value={form.preferredDateTime} onChange={(e) => update("preferredDateTime", e.target.value)} className={inputClass} />
              </div>
            </div>
            <div>
              <label htmlFor="repair-issue" className={labelClass}>What is the problem?</label>
              <textarea
                id="repair-issue"
                required
                rows={2}
                value={form.issueDescription}
                onChange={(e) => update("issueDescription", e.target.value)}
                className={`${inputClass} resize-y`}
                placeholder="Example: cracked LCD, a computer part to replace, an OS to install, or the parts for a custom PC build."
              />
            </div>
            <div>
              <p className={labelClass}>Picture or video of the problem (optional, up to 4)</p>
              <ChatPendingAttachments
                files={bookingPhotos}
                onRemove={(index) => setBookingPhotos((current) => current.filter((_, i) => i !== index))}
              />
              <MediaButtons
                onFiles={(picked) => setBookingPhotos((current) => [...current, ...picked].slice(0, 4))}
              />
              <p className="mt-1 text-[11px] text-slate-500">A clear picture helps FixHub check the problem faster.</p>
            </div>
            <div>
              <label htmlFor="repair-method" className={labelClass}>How will the unit get to the shop?</label>
              <select id="repair-method" value={form.pickupMethod} onChange={(e) => update("pickupMethod", e.target.value)} className={inputClass}>
                <option value="drop_off">I will drop it off</option>
                <option value="pickup">Pickup request (to confirm)</option>
              </select>
            </div>
            <label className="flex items-start gap-3 rounded-2xl border border-amber-300/30 bg-amber-400/10 p-3 text-sm leading-6 text-amber-100">
              <input type="checkbox" checked={bookingConfirm} onChange={(e) => setBookingConfirm(e.target.checked)} className="mt-1 h-5 w-5 shrink-0" />
              <span>Confirm booking summary: device, issue, and contact are correct. After submit, details lock; corrections go through chat/Admin. Double-tap will not duplicate.</span>
            </label>
            <button
              type="submit"
              disabled={submitting || !bookingConfirm}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-brand-500 px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? <LoaderCircle size={16} className="animate-spin" /> : <Wrench size={16} />}
              {submitting ? "Sending request..." : "Send repair request"}
            </button>
            <p className="text-center text-xs leading-5 text-slate-500">
              Back up your files first if you can. Your contact number is only used for this repair.
            </p>
          </form>
        </div>
        </div>
      </section>

      <section className="mt-3 grid grid-cols-4 gap-2 sm:mt-4 sm:gap-3" aria-label="Quick actions">
        {[
          { to: "/?book=1", label: "Book repair", sub: "No account needed", icon: Wrench },
          { to: "/track-repair", label: "Track repair", sub: "Request number + contact", icon: SearchCheck },
          { to: "/estimate", label: "Estimate", sub: "Price range calculator", icon: Calculator },
          { to: "/queue", label: "Queue", sub: "Live shop queue", icon: Ticket }
        ].map(({ to, label, sub, icon: Icon }) => (
          <Link key={label} to={to} className="fx-stat block text-center transition hover:-translate-y-0.5 sm:text-left">
            <span className="fx-acctext inline-flex"><Icon size={18} /></span>
            <span className="v !text-xs leading-tight [overflow-wrap:normal] sm:!text-lg">{label}</span>
            <p className="hidden !normal-case !tracking-normal sm:block">{sub}</p>
          </Link>
        ))}
      </section>

      {endingSoon.length ? (
        <section className="mt-5 sm:mt-8" aria-label="Bidding ending soon">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-xl font-semibold text-white sm:text-2xl">Bidding ending soon</h2>
              <p className="mt-0.5 line-clamp-1 text-xs leading-5 text-slate-400 sm:text-sm">
                Tested units, no account needed to bid. Meetup and test before payment in Aurora, Isabela.
              </p>
            </div>
            <Link to="/bidding" className="fx-chip-btn shrink-0">See all</Link>
          </div>
          {/* Swipe row on phones so 4 listings take one card of height. */}
          <div className="fx-scroll-row mt-3 sm:grid-cols-2 lg:grid-cols-4">
            {endingSoon.map((auction) => (
              <AuctionCard
                key={auction._id}
                auction={auction}
                offsetMs={auctionOffsetMs}
                watched={watchlist.includes(String(auction._id))}
                onToggleWatch={toggleWatch}
              />
            ))}
          </div>
        </section>
      ) : null}

      <section id="services" className="mt-4 scroll-mt-20 sm:mt-8">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-xl font-semibold text-white sm:text-2xl">Services</h2>
          <p className="text-xs leading-5 text-slate-400 sm:text-sm">
            Price range after check-up; final price confirmed before repair.
          </p>
        </div>

        {/* What we do: one glance, short chips. Tap a chip to open the
            matching Services group below. */}
        <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">What we do</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5 sm:gap-2">
          {WHAT_WE_DO.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => openServiceGroup(item.category)}
              className="fx-chip-btn min-h-9 !px-3 !py-1.5 !text-xs"
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Phone: each category is one collapsed row, tap to expand.
            Desktop: all groups open, full list clear. */}
        <div className="mt-3 grid items-start gap-2 sm:gap-2.5 lg:grid-cols-2">
          {serviceGroups.map((group) => {
            const Icon = CATEGORY_ICONS[group.key] || Wrench;
            return (
              <details
                key={group.key}
                id={`service-group-${group.key}`}
                open={openGroups.has(group.key)}
                onToggle={(event) => setGroupOpen(group.key, event.currentTarget.open)}
                className="fx-accordion fx-card scroll-mt-20 overflow-hidden rounded-2xl"
              >
                <summary className="flex min-h-12 items-center gap-2.5 px-3 py-2 sm:min-h-[52px] sm:gap-3 sm:px-3.5">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand-500/30 bg-brand-500/10 text-brand-50 sm:h-9 sm:w-9 sm:rounded-xl">
                    <Icon size={16} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white sm:text-base">
                    {group.label}
                    <span className="ml-2 text-xs font-normal text-slate-400">
                      {group.services.length} services
                      {group.description ? (
                        <span className="hidden lg:inline"> · {group.description}</span>
                      ) : null}
                    </span>
                  </span>
                  <ChevronDown size={18} className="fx-acc-chevron text-slate-400" />
                </summary>
                <ul className="grid gap-x-4 border-t border-white/10 px-3 py-1.5 sm:grid-cols-2 sm:px-3.5 sm:py-2">
                  {group.services.map((service) => (
                    <li key={service.key || service.label} className="flex gap-2 border-b border-white/5 py-1.5 last:border-b-0 sm:py-2">
                      <CircleCheck size={15} className="mt-0.5 shrink-0 text-brand-50" />
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold leading-5 text-white">{service.label}</p>
                        {service.description ? (
                          <p className="line-clamp-1 text-xs leading-4 text-slate-400 sm:line-clamp-2">{service.description}</p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      </section>

      <section className="mt-4 sm:mt-8">
        <h2 className="text-xl font-semibold text-white sm:text-2xl">How it works</h2>
        {/* Phone: swipe sideways through 4 short steps, one card tall.
            Desktop: 4 clear columns with the full text. */}
        <ol className="-mx-1 mt-2.5 flex snap-x snap-mandatory gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:mt-3 sm:grid sm:grid-cols-2 sm:gap-2.5 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="fx-card w-[62%] shrink-0 snap-start rounded-2xl p-3 transition hover:-translate-y-0.5 sm:w-auto sm:shrink sm:rounded-[18px] sm:p-4"
            >
              <div className="flex items-center gap-2">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-500 text-[11px] font-bold sm:h-7 sm:w-7 sm:text-xs">
                  {index + 1}
                </span>
                <h3 className="min-w-0 truncate text-sm font-semibold text-white">{step.title}</h3>
              </div>
              <p className="mt-1.5 text-xs leading-5 text-slate-400 sm:hidden">{step.short}</p>
              <p className="mt-1.5 hidden text-xs leading-5 text-slate-400 sm:block sm:text-sm sm:leading-6">{step.text}</p>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex gap-2.5 sm:mt-4 sm:flex-wrap">
          <button
            type="button"
            onClick={() => document.getElementById("book")?.scrollIntoView({ behavior: "smooth" })}
            className="fx-btn-primary min-h-11 flex-1 !py-2.5 sm:flex-none"
          >
            <Wrench size={16} /> Book a repair
          </button>
          <Link to="/contact" className="fx-btn-ghost min-h-11 flex-1 whitespace-nowrap !py-2.5 sm:flex-none">
            Contact<span className="hidden sm:inline">&nbsp;/ message us</span>
          </Link>
        </div>
      </section>
    </main>
  );
}
