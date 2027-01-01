import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CircleCheck, Laptop, LoaderCircle, MessageSquare, Monitor, SearchCheck, Smartphone, Tablet, Wrench } from "lucide-react";
import ChatPendingAttachments from "../common/ChatPendingAttachments";
import { MediaButtons } from "../common/MediaPicker";
import ConfirmSheet from "./ConfirmSheet";
import { FALLBACK_REPAIR_SERVICES, groupRepairServices } from "../../utils/repairServices";

// One booking form for guest + account (audit: 4 short pages, same
// form). 1 What is broken? 2 Photo 3 Who are you? 4 Check first.
// No preferred date (schedule is chosen after the quote), no confirm
// checkbox (Send booking opens a short confirm sheet). Extra fields
// (serial/color/accessories/alternate contact/pickup method) stay
// reachable under "More details (optional)" on page 1.
const DEVICES = [
  { value: "phone", label: "Phone", icon: Smartphone, categories: ["phone", "software"] },
  { value: "laptop", label: "Laptop", icon: Laptop, categories: ["laptop", "software"] },
  { value: "computer", label: "Desktop", icon: Monitor, categories: ["computer", "software"] },
  { value: "tablet", label: "Tablet", icon: Tablet, categories: ["phone", "software"] },
  { value: "other", label: "Other", icon: Wrench, categories: ["phone", "laptop", "computer", "software", "other"] }
];
const PAGE_TITLES = ["What is broken?", "Photo of the problem", "Who are you?", "Check first"];
const inputClass =
  "w-full min-w-0 rounded-xl border border-white/10 bg-slate-950/40 px-3 py-2.5 text-sm text-white outline-none transition focus:border-brand-500/60";
const labelClass = "mb-1 block text-xs font-medium text-slate-200";

function newSubmissionKey() {
  return `booking-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// Stable per form session: refresh/reopen reuses the same key (so a
// re-submit cannot duplicate), cleared only after a successful send.
function loadSubmissionKey(storageKey) {
  try {
    const saved = window.sessionStorage.getItem(storageKey);
    if (saved) return saved;
    const key = newSubmissionKey();
    window.sessionStorage.setItem(storageKey, key);
    return key;
  } catch {
    return newSubmissionKey();
  }
}

export default function BookingWizard({
  services = FALLBACK_REPAIR_SERVICES,
  account = false,
  initialName = "",
  initialContact = "",
  prefill = null,
  storageKey = "fixhub-booking-submission-key",
  trackHref = "/track-repair",
  chatHref = "/track-repair?chat=1",
  onSubmit
}) {
  const [page, setPage] = useState(0);
  const [form, setForm] = useState({
    name: initialName || "",
    contactNumber: initialContact || "",
    deviceType: "phone",
    brand: "",
    model: "",
    serviceKey: "",
    serviceLabel: "",
    issueDescription: "",
    pickupMethod: "drop_off",
    serialNumber: "",
    color: "",
    accessories: "",
    alternateContact: ""
  });
  const [files, setFiles] = useState([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [submissionKey, setSubmissionKey] = useState(() => loadSubmissionKey(storageKey));

  // Account autofill / estimate handoff: fill only blanks, never
  // overwrite what the customer already typed.
  useEffect(() => {
    setForm((current) => ({
      ...current,
      name: current.name || initialName || "",
      contactNumber: current.contactNumber || initialContact || "",
      brand: current.brand || prefill?.brand || "",
      model: current.model || prefill?.model || "",
      deviceType: prefill?.deviceType && DEVICES.some((d) => d.value === prefill.deviceType) ? prefill.deviceType : current.deviceType
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialName, initialContact, prefill?.brand, prefill?.model, prefill?.deviceType]);

  const serviceGroups = useMemo(() => groupRepairServices(services?.length ? services : FALLBACK_REPAIR_SERVICES), [services]);
  const device = DEVICES.find((d) => d.value === form.deviceType) || DEVICES[0];
  const visibleServices = useMemo(
    () => serviceGroups.filter((group) => device.categories.includes(group.key)).flatMap((group) => group.services),
    [serviceGroups, device]
  );

  useEffect(() => {
    if (!visibleServices.length) return;
    const wanted = prefill?.serviceKey ? visibleServices.find((s) => s.key === prefill.serviceKey) : null;
    setForm((current) => {
      if (visibleServices.some((s) => s.label === current.serviceLabel)) return current;
      const picked = wanted || visibleServices[0];
      return { ...current, serviceKey: picked.key || "", serviceLabel: picked.label };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleServices, prefill?.serviceKey]);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function validatePage(target) {
    if (target === 0 && !form.issueDescription.trim()) return "Tell us what is broken first.";
    if (target === 2 && (!form.name.trim() || !form.contactNumber.trim())) return "Name and contact number first.";
    return "";
  }

  function goNext() {
    const problem = validatePage(page);
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setPage((current) => Math.min(3, current + 1));
  }

  async function sendBooking() {
    setSubmitting(true);
    setError("");
    try {
      const outcome = await onSubmit({ ...form, submissionKey }, files);
      try {
        window.sessionStorage.removeItem(storageKey);
      } catch {
        /* sessionStorage unavailable; key still rotates below */
      }
      setSubmissionKey(newSubmissionKey());
      setConfirmOpen(false);
      setResult(outcome || {});
      setFiles([]);
    } catch (requestError) {
      setConfirmOpen(false);
      setError(requestError?.message || "Your request was not sent. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function bookAnother() {
    setResult(null);
    setPage(0);
    setError("");
    setForm((current) => ({
      ...current,
      brand: "",
      model: "",
      issueDescription: "",
      serialNumber: "",
      color: "",
      accessories: "",
      alternateContact: ""
    }));
    try {
      const key = newSubmissionKey();
      window.sessionStorage.setItem(storageKey, key);
      setSubmissionKey(key);
    } catch {
      setSubmissionKey(newSubmissionKey());
    }
  }

  if (result) {
    return (
      <div className="rounded-xl border border-emerald-300/20 bg-emerald-400/10 p-4 text-sm leading-6 text-emerald-50">
        <p className="inline-flex items-center gap-2 font-semibold">
          <CircleCheck size={16} /> Booking sent
        </p>
        {result.requestNumber ? (
          <>
            <p className="mt-2 text-xs uppercase tracking-[0.2em] text-emerald-100/80">Request number</p>
            <p className="mt-1 break-all font-mono text-2xl font-extrabold text-white">{result.requestNumber}</p>
          </>
        ) : null}
        {result.message ? <p className="mt-2">{result.message}</p> : null}
        <p className="mt-2 text-emerald-100/90">Next: FixHub will accept and check your unit. Save your request number with your contact number.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to={trackHref} className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600">
            <SearchCheck size={15} /> Track my repair
          </Link>
          <Link to={chatHref} className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-white/20 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10">
            <MessageSquare size={15} /> Chat FixHub
          </Link>
          <button type="button" onClick={bookAnother} className="inline-flex min-h-[48px] items-center rounded-full px-3 py-2.5 text-sm font-semibold text-emerald-100 underline underline-offset-4">
            Book another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-extrabold text-white">{PAGE_TITLES[page]}{page === 1 ? " (optional)" : ""}</h3>
        <span className="shrink-0 text-xs font-semibold text-slate-400">Step {page + 1} of 4</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
        <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${((page + 1) / 4) * 100}%` }} />
      </div>
      {error ? (
        <div className="mt-3 rounded-xl border border-rose-300/20 bg-rose-400/10 p-3 text-sm leading-6 text-rose-50">{error}</div>
      ) : null}

      {page === 0 ? (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Device">
            {DEVICES.slice(0, 4).map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={form.deviceType === value}
                onClick={() => update("deviceType", value)}
                className={`flex min-h-[64px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-sm font-bold transition ${form.deviceType === value ? "border-brand-400/60 bg-brand-500/20 text-white" : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"}`}
              >
                <Icon size={20} /> {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={form.deviceType === "other"}
            onClick={() => update("deviceType", "other")}
            className={`min-h-[40px] rounded-full border px-4 py-1.5 text-xs font-semibold ${form.deviceType === "other" ? "border-brand-400/60 bg-brand-500/20 text-white" : "border-white/10 bg-white/5 text-slate-400"}`}
          >
            Other gadget
          </button>
          <div>
            <p className={labelClass}>Service</p>
            <div className="flex flex-wrap gap-1.5">
              {visibleServices.map((service) => (
                <button
                  key={service.key || service.label}
                  type="button"
                  aria-pressed={form.serviceLabel === service.label}
                  onClick={() => setForm((current) => ({ ...current, serviceKey: service.key || "", serviceLabel: service.label }))}
                  className={`min-h-[40px] rounded-full border px-3 py-1.5 text-xs font-semibold transition ${form.serviceLabel === service.label ? "border-brand-400/60 bg-brand-500/20 text-white" : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"}`}
                >
                  {service.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
            <div>
              <label htmlFor="bw-brand" className={labelClass}>Brand</label>
              <input id="bw-brand" value={form.brand} onChange={(e) => update("brand", e.target.value)} className={inputClass} placeholder="e.g. Infinix" />
            </div>
            <div>
              <label htmlFor="bw-model" className={labelClass}>Model</label>
              <input id="bw-model" value={form.model} onChange={(e) => update("model", e.target.value)} className={inputClass} placeholder="e.g. Smart 8" />
            </div>
          </div>
          <div>
            <label htmlFor="bw-issue" className={labelClass}>What is the problem?</label>
            <textarea
              id="bw-issue"
              required
              rows={3}
              value={form.issueDescription}
              onChange={(e) => update("issueDescription", e.target.value)}
              className={`${inputClass} resize-y`}
              placeholder="Example: cracked LCD, ayaw mag-charge, OS install, or parts for a custom PC build."
            />
          </div>
          <details className="rounded-xl border border-white/10 bg-white/5">
            <summary className="flex min-h-[44px] cursor-pointer items-center px-3 py-2 text-sm font-semibold text-slate-200">More details (optional)</summary>
            <div className="space-y-3 border-t border-white/10 px-3 py-3">
              <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
                <div>
                  <label htmlFor="bw-serial" className={labelClass}>Serial number</label>
                  <input id="bw-serial" value={form.serialNumber} onChange={(e) => update("serialNumber", e.target.value)} className={inputClass} placeholder="Optional" />
                </div>
                <div>
                  <label htmlFor="bw-color" className={labelClass}>Color</label>
                  <input id="bw-color" value={form.color} onChange={(e) => update("color", e.target.value)} className={inputClass} placeholder="Optional" />
                </div>
              </div>
              <div>
                <label htmlFor="bw-accessories" className={labelClass}>Accessories kasama</label>
                <input id="bw-accessories" value={form.accessories} onChange={(e) => update("accessories", e.target.value)} className={inputClass} placeholder="Charger, case, keyboard" />
              </div>
              <div>
                <label htmlFor="bw-alt" className={labelClass}>Alternate contact</label>
                <input id="bw-alt" value={form.alternateContact} onChange={(e) => update("alternateContact", e.target.value)} className={inputClass} placeholder="Optional" />
              </div>
              <div>
                <label htmlFor="bw-method" className={labelClass}>How will the unit get to the shop?</label>
                <select id="bw-method" value={form.pickupMethod} onChange={(e) => update("pickupMethod", e.target.value)} className={inputClass}>
                  <option value="drop_off">I will drop it off</option>
                  <option value="pickup">Pickup request (to confirm)</option>
                </select>
              </div>
            </div>
          </details>
        </div>
      ) : null}

      {page === 1 ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm leading-6 text-slate-300">A clear picture helps FixHub check the problem faster. Up to 4 files. You can skip this.</p>
          <ChatPendingAttachments files={files} onRemove={(index) => setFiles((current) => current.filter((_, i) => i !== index))} />
          <MediaButtons onFiles={(picked) => setFiles((current) => [...current, ...picked].slice(0, 4))} />
        </div>
      ) : null}

      {page === 2 ? (
        <div className="mt-4 space-y-3">
          {account ? <p className="text-sm text-slate-400">From your account. Please check if correct.</p> : null}
          <div>
            <label htmlFor="bw-name" className={labelClass}>Your name</label>
            <input id="bw-name" required value={form.name} onChange={(e) => update("name", e.target.value)} className={inputClass} placeholder="Juan Dela Cruz" autoComplete="name" />
          </div>
          <div>
            <label htmlFor="bw-contact" className={labelClass}>Contact number</label>
            <input id="bw-contact" required value={form.contactNumber} onChange={(e) => update("contactNumber", e.target.value)} className={inputClass} placeholder="09xx xxx xxxx" autoComplete="tel" inputMode="tel" />
          </div>
          <p className="text-xs leading-5 text-slate-500">Your contact number is only used for this repair.</p>
        </div>
      ) : null}

      {page === 3 ? (
        <dl className="mt-4 space-y-2 rounded-2xl border border-white/10 bg-slate-950/30 p-4 text-sm">
          {[
            ["Device", `${device.label}${form.brand || form.model ? ` — ${[form.brand, form.model].filter(Boolean).join(" ")}` : ""}`],
            ["Service", form.serviceLabel || "Check-up"],
            ["Problem", form.issueDescription],
            ["Picture", files.length ? `${files.length} file(s)` : "None"],
            ["Name", form.name],
            ["Contact", form.contactNumber]
          ].map(([label, value]) => (
            <div key={label} className="flex gap-3">
              <dt className="w-20 shrink-0 font-semibold text-slate-400">{label}</dt>
              <dd className="min-w-0 break-words text-white">{value}</dd>
            </div>
          ))}
          <p className="pt-1 text-xs leading-5 text-slate-500">Price is confirmed after check-up. Repair starts only after you approve the quote. Back up your files first if you can.</p>
        </dl>
      ) : null}

      <div className="mt-5 flex items-center gap-2">
        {page > 0 ? (
          <button type="button" onClick={() => { setError(""); setPage((current) => current - 1); }} className="inline-flex min-h-[52px] items-center justify-center rounded-full border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-white">
            Back
          </button>
        ) : null}
        {page < 3 ? (
          <button type="button" onClick={goNext} className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-full bg-brand-500 px-6 py-3 text-base font-extrabold text-white transition hover:bg-brand-600">
            {page === 1 && !files.length ? "Skip for now" : "Next"}
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={() => setConfirmOpen(true)}
            className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-full bg-brand-500 px-6 py-3 text-base font-extrabold text-white transition hover:bg-brand-600 disabled:opacity-60"
          >
            {submitting ? <LoaderCircle size={16} className="animate-spin" /> : <Wrench size={16} />}
            Send booking
          </button>
        )}
      </div>

      <ConfirmSheet
        open={confirmOpen}
        title="Send booking?"
        summary={<p>{device.label}{form.brand || form.model ? ` ${[form.brand, form.model].filter(Boolean).join(" ")}` : ""} — {form.issueDescription}. Contact: {form.contactNumber}. After send, details stay as sent; corrections go through chat.</p>}
        confirmLabel="Confirm"
        busy={submitting}
        onBack={() => setConfirmOpen(false)}
        onConfirm={sendBooking}
      />
    </div>
  );
}
