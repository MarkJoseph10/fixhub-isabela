import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Calculator,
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
import { FixHubMark } from "../../components/common/FixHubLogo";
import { apiErrorMessage } from "../../utils/apiError";
import AuctionCard from "../../components/auction/AuctionCard";
import { loadWatchlist, saveWatchlist, serverOffsetMs } from "../../utils/auctions";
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
  { title: "Book a repair", text: "Send your name, contact number, device model, and the problem. No account needed." },
  { title: "Unit is checked", text: "You get a price range after check-up. The final price is confirmed with you before any repair starts." },
  { title: "Approve, then repair", text: "Repair only starts after you approve the final price. Track the status anytime with your request number." },
  { title: "Pick up your unit", text: "Pay on pickup (cash or GCash). Warranty details are confirmed before repair." }
];

const inputClass =
  "w-full rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none transition focus:border-brand-500/60";
const labelClass = "mb-1.5 block text-sm font-medium text-slate-200";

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

  function toggleWatch(auction) {
    setWatchlist((current) => {
      const watching = current.includes(String(auction._id));
      const next = watching
        ? current.filter((id) => id !== String(auction._id))
        : [...current, String(auction._id)];
      saveWatchlist(next);
      api.post(`/auctions/${auction._id}/watch`, { watching: !watching }).catch(() => {});
      return next;
    });
  }

  // Book-repair links use /?book=1 (not /#book) so they also work in
  // the APK, where the route itself lives in the hash.
  useEffect(() => {
    if (new URLSearchParams(routerLocation.search).get("book")) {
      document.getElementById("book")?.scrollIntoView({ behavior: "smooth" });
    }
  }, [routerLocation.search]);

  useEffect(() => {
    if (user?.name) {
      setForm((current) => ({ ...current, name: current.name || user.name }));
    }
  }, [user?.name]);

  const facebookUrl = settings.socialLinks?.facebook || "";
  const location = shop?.location || "Aurora, Isabela";
  const pricingNote =
    shop?.pricingNote ||
    "Price depends on the device model and the part needed. You get a price range after the unit is checked, and the final price is confirmed with you before any repair starts.";
  const warrantyNote = shop?.warrantyNote || "Warranty details are confirmed before repair.";
  const scopeNote = shop?.scopeNote || REPAIR_SCOPE_NOTE;

  const serviceGroups = useMemo(() => groupRepairServices(services), [services]);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setResult(null);
    try {
      if (user && !isAdmin) {
        const { data } = await api.post("/repairs", form);
        setResult({
          requestNumber: data.repairRequest?.requestNumber || "",
          message: "Repair booking submitted. You can also follow it under My repairs."
        });
      } else {
        const { data } = await api.post("/repairs/public", form);
        setResult({ requestNumber: data.requestNumber || "", message: data.message });
      }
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
    <main className="page-shell py-6 sm:py-10">
      <section className="fx-hero p-5 sm:p-8">
        <div className="fx-hero-glow" aria-hidden />
        <div className="relative grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
        <div>
          <div className="flex items-center gap-3">
            <FixHubMark size={56} />
            <p className="inline-flex items-center gap-2 rounded-full border border-brand-500/30 bg-brand-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-brand-50">
              <MapPin size={14} /> {location}
            </p>
          </div>
          <h1 className="mt-5 text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl">
            {settings.content?.heroTitle || "Phone, laptop, and computer repair, checked first before you pay."}
          </h1>
          <p className="mt-4 max-w-xl text-base leading-7 text-slate-300">
            {settings.content?.heroDescription ||
              `Phone parts, laptop parts and upgrades, desktop computer parts and custom PC builds, plus Windows/OS and software services, by one technician in ${location}. Send the model and the problem, get the price confirmed after check-up, and approve before any work starts.`}
          </p>
          {settings.content?.announcement ? (
            <p className="mt-4 inline-flex rounded-full border border-brand-500/30 bg-brand-500/10 px-4 py-2 text-sm font-semibold text-brand-50">
              {settings.content.announcement}
            </p>
          ) : null}
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => document.getElementById("book")?.scrollIntoView({ behavior: "smooth" })}
              className="fx-btn-primary"
            >
              <Wrench size={16} /> Book a repair
            </button>
            <Link
              to="/track-repair"
              className="fx-btn-ghost"
            >
              <SearchCheck size={16} /> Track my repair
            </Link>
            {facebookUrl ? (
              <a
                href={facebookUrl}
                target="_blank"
                rel="noreferrer"
                className="fx-btn-ghost"
              >
                Facebook Page
              </a>
            ) : null}
          </div>
          <div className="mt-6 grid gap-3 text-sm leading-6 text-slate-300 sm:grid-cols-2">
            <p className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <span className="font-semibold">Price:</span> {pricingNote}
            </p>
            <p className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <ShieldCheck size={15} /> Warranty:
              </span>{" "}
              {warrantyNote}
            </p>
          </div>
          <p className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-400/10 p-4 text-sm leading-6 text-amber-50">
            {scopeNote} The final price is confirmed after check-up, before you pay for
            anything.
          </p>
        </div>

        <div id="book" className="fx-card scroll-mt-24 rounded-[28px] p-5 sm:p-6">
          <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Repair request</p>
          <h2 className="mt-2 text-2xl font-semibold text-white">Book a repair</h2>
          <p className="mt-1 text-sm leading-6 text-slate-400">
            No account needed. You will get a request number to track your repair.
          </p>

          {result ? (
            <div className="mt-5 rounded-2xl border border-emerald-300/20 bg-emerald-400/10 p-4 text-sm leading-6 text-emerald-50">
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
                <Link to="/track-repair" className="font-semibold underline">
                  Track my repair
                </Link>{" "}
                for updates.
              </p>
            </div>
          ) : null}
          {error ? (
            <div className="mt-5 rounded-2xl border border-rose-300/20 bg-rose-400/10 p-4 text-sm leading-6 text-rose-50">
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="repair-name" className={labelClass}>Your name</label>
                <input id="repair-name" required value={form.name} onChange={(e) => update("name", e.target.value)} className={inputClass} placeholder="Juan Dela Cruz" autoComplete="name" />
              </div>
              <div>
                <label htmlFor="repair-contact" className={labelClass}>Contact number</label>
                <input id="repair-contact" required value={form.contactNumber} onChange={(e) => update("contactNumber", e.target.value)} className={inputClass} placeholder="09xx xxx xxxx" autoComplete="tel" inputMode="tel" />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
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
            <div className="grid gap-4 sm:grid-cols-2">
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
                rows={4}
                value={form.issueDescription}
                onChange={(e) => update("issueDescription", e.target.value)}
                className={`${inputClass} resize-y`}
                placeholder="Example: cracked LCD, a computer part to replace, an OS to install, or the parts for a custom PC build."
              />
            </div>
            <div>
              <label htmlFor="repair-method" className={labelClass}>How will the unit get to the shop?</label>
              <select id="repair-method" value={form.pickupMethod} onChange={(e) => update("pickupMethod", e.target.value)} className={inputClass}>
                <option value="drop_off">I will drop it off</option>
                <option value="pickup">Pickup request (to confirm)</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-500 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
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

      <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Quick actions">
        {[
          { to: "/?book=1", label: "Book a repair", sub: "No account needed", icon: Wrench },
          { to: "/track-repair", label: "Track repair", sub: "Request number + contact", icon: SearchCheck },
          { to: "/estimate", label: "Estimate", sub: "Price range calculator", icon: Calculator },
          { to: "/queue", label: "Walk-in queue", sub: "Live shop queue", icon: Ticket }
        ].map(({ to, label, sub, icon: Icon }) => (
          <Link key={label} to={to} className="fx-stat block transition hover:-translate-y-0.5">
            <span className="fx-acctext inline-flex"><Icon size={20} /></span>
            <span className="v !text-base sm:!text-lg">{label}</span>
            <p className="!normal-case !tracking-normal">{sub}</p>
          </Link>
        ))}
      </section>

      {endingSoon.length ? (
        <section className="mt-14" aria-label="Bidding ending soon">
          <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Bidding</p>
          <h2 className="mt-2 text-3xl font-semibold text-white">Ending soon</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
            Tested units up for bidding. No account needed to bid, meetup and test before payment
            in Aurora, Isabela.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
          <Link to="/bidding" className="fx-btn-ghost mt-6">
            See all bidding listings
          </Link>
        </section>
      ) : null}

      <section id="services" className="mt-14 scroll-mt-24">
        <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Services</p>
        <h2 className="mt-2 text-3xl font-semibold text-white">What we do</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
          Four groups: phone, laptop, computer, and software. Price range after check-up;
          final price confirmed before repair.
        </p>
        <div className="mt-6 grid items-start gap-4 lg:grid-cols-2">
          {serviceGroups.map((group) => {
            const Icon = CATEGORY_ICONS[group.key] || Wrench;
            return (
              <article key={group.key} className="fx-card rounded-[24px] p-5 sm:p-6">
                <div className="flex items-start gap-3">
                  <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-brand-500/30 bg-brand-500/10 text-brand-50">
                    <Icon size={20} />
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold text-white">{group.label}</h3>
                    {group.description ? (
                      <p className="mt-0.5 text-sm leading-6 text-slate-400">{group.description}</p>
                    ) : null}
                  </div>
                </div>
                <ul className="mt-4 divide-y divide-white/5">
                  {group.services.map((service) => (
                    <li key={service.key || service.label} className="flex gap-2.5 py-2.5">
                      <CircleCheck size={16} className="mt-1 shrink-0 text-brand-50" />
                      <div>
                        <p className="text-sm font-semibold text-white">{service.label}</p>
                        {service.description ? (
                          <p className="text-sm leading-5 text-slate-400">{service.description}</p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      </section>

      <section className="mt-14">
        <p className="text-xs uppercase tracking-[0.28em] text-slate-400">How it works</p>
        <h2 className="mt-2 text-3xl font-semibold text-white">How repair works</h2>
        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => (
            <li key={step.title} className="fx-card rounded-[24px] p-5 transition hover:-translate-y-0.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-brand-500 text-sm font-bold">
                {index + 1}
              </span>
              <h3 className="mt-3 font-semibold text-white">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-6 text-slate-400">{step.text}</p>
            </li>
          ))}
        </ol>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => document.getElementById("book")?.scrollIntoView({ behavior: "smooth" })}
            className="fx-btn-primary"
          >
            <Wrench size={16} /> Book a repair
          </button>
          <Link to="/contact" className="fx-btn-ghost">
            Contact / message us
          </Link>
        </div>
      </section>
    </main>
  );
}
