import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  BatteryCharging,
  Calculator,
  CircleCheck,
  Keyboard,
  LoaderCircle,
  MapPin,
  MonitorSmartphone,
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

// Phase 2 public repair page. No account needed to read services, book a
// repair request, or track one. No fake social proof or invented
// prices/warranty days: price range and final price are confirmed
// after the unit is checked, warranty details before repair.
const FALLBACK_SERVICES = [
  { key: "lcd", label: "LCD / screen replacement", description: "Cracked, black, flickering, or unresponsive phone and laptop screens.", icon: Smartphone },
  { key: "battery", label: "Battery replacement", description: "Swollen, fast-draining, or dead batteries for phones and laptops.", icon: BatteryCharging },
  { key: "buttons", label: "Buttons and small parts", description: "Power/volume buttons and other replaceable small parts.", icon: Wrench },
  { key: "keyboard", label: "Laptop keyboard replacement", description: "Dead keys, stuck keys, or a full keyboard replacement.", icon: Keyboard },
  { key: "software", label: "Software and troubleshooting", description: "Reformat, OS install, drivers, slow unit, and software troubleshooting.", icon: MonitorSmartphone },
  { key: "checkup", label: "Check-up / diagnosis", description: "Not sure what is broken? The unit is checked first and the price is confirmed before repair.", icon: SearchCheck }
];

const ICONS = {
  lcd: Smartphone,
  battery: BatteryCharging,
  buttons: Wrench,
  keyboard: Keyboard,
  software: MonitorSmartphone,
  checkup: SearchCheck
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
  const { user, isAdmin } = useAuth();
  const { settings } = useStoreSettings();
  const [services, setServices] = useState(FALLBACK_SERVICES);
  const [shop, setShop] = useState(null);
  const [form, setForm] = useState({
    name: "",
    contactNumber: "",
    deviceType: "phone",
    brand: "",
    model: "",
    serviceLabel: "LCD / screen replacement",
    issueDescription: "",
    preferredDateTime: "",
    pickupMethod: "drop_off"
  });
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
          setServices(data.services.map((service) => ({ ...service, icon: ICONS[service.key] || Wrench })));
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

  useEffect(() => {
    if (window.location.hash === "#book") {
      document.getElementById("book")?.scrollIntoView({ behavior: "smooth" });
    }
  }, []);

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
  const scopeNote =
    shop?.scopeNote || "Replacement-part repairs only. Board-level repair and water-damage repair are not offered.";

  const serviceOptions = useMemo(() => services.map((service) => service.label), [services]);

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
            Phone and laptop repair, checked first before you pay.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-7 text-slate-300">
            LCD, battery, buttons, keyboard, and software repair by one technician in {location}.
            Send the model and the problem, get the price confirmed after check-up, and approve
            before any repair starts.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="#book"
              className="fx-btn-primary"
            >
              <Wrench size={16} /> Book a repair
            </a>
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
            {scopeNote} If the problem needs board-level work, you will be told during check-up
            before you pay for anything.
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
                  {serviceOptions.map((label) => (
                    <option key={label} value={label}>{label}</option>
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
                placeholder="Example: cracked LCD, display still shows but half of the screen does not respond to touch."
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
          { to: "/#book", label: "Book a repair", sub: "No account needed", icon: Wrench },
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

      <section className="mt-14">
        <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Repair services</p>
        <h2 className="mt-2 text-3xl font-semibold text-white">What we repair</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((service) => {
            const Icon = service.icon || Wrench;
            return (
              <article key={service.key || service.label} className="fx-card rounded-[24px] p-5 transition hover:-translate-y-0.5">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-brand-500/30 bg-brand-500/10 text-brand-50">
                  <Icon size={20} />
                </span>
                <h3 className="mt-4 font-semibold text-white">{service.label}</h3>
                <p className="mt-1.5 text-sm leading-6 text-slate-400">{service.description}</p>
                <p className="mt-3 text-sm text-slate-300">
                  Price range after check-up; final price confirmed before repair.
                </p>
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
          <a href="#book" className="fx-btn-primary">
            <Wrench size={16} /> Book a repair
          </a>
          <Link to="/contact" className="fx-btn-ghost">
            Contact / message us
          </Link>
        </div>
      </section>
    </main>
  );
}
