import { useState } from "react";
import { Link } from "react-router-dom";
import { Ban, CheckCircle2, Circle, CircleDot, LoaderCircle, SearchCheck, Wrench } from "lucide-react";
import api from "../../api/client";
import GuestRepairChat from "../../components/chat/GuestRepairChat";
import { resolveMediaUrl } from "../../utils/media";
import { formatRepairDateTime, getRepairStatusLabel, getRepairStatusTone } from "../../utils/repairs";

// Public repair tracking (Phase 2): request number + contact number used
// at booking. No account needed.
const inputClass =
  "w-full rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none transition focus:border-brand-500/60";
const labelClass = "mb-1.5 block text-sm font-medium text-slate-200";

const GUEST_SESSION_KEY = "fixhub-guest-repair";

function loadGuestSession() {
  try {
    return JSON.parse(window.localStorage.getItem(GUEST_SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

export default function TrackRepairPage() {
  const [guestSession, setGuestSession] = useState(() => loadGuestSession());
  const [form, setForm] = useState({
    requestNumber: guestSession?.requestNumber || "",
    contactNumber: ""
  });
  const [repair, setRepair] = useState(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setRepair(null);
    try {
      const { data } = await api.post("/repairs/track", {
        requestNumber: form.requestNumber.trim().toUpperCase(),
        contactNumber: form.contactNumber.trim()
      });
      setRepair(data.repairRequest);
      if (data.guestToken) {
        const session = {
          token: data.guestToken,
          requestNumber: data.repairRequest.requestNumber
        };
        window.localStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(session));
        setGuestSession(session);
      }
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          "Could not check right now. Please check your connection and try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  // ?chat=1 deep link: GuestRepairChat opens the full-screen chat
  // page itself once the guest session exists.

  return (
    <main className="page-shell py-4 sm:py-8">
      <div className="mx-auto max-w-2xl">
        <h1 className="text-2xl font-semibold text-white sm:text-3xl">Check your repair status</h1>
        <p className="mt-1 text-xs leading-5 text-slate-400 sm:text-sm sm:leading-6">
          Enter the request number you got when you booked, plus the contact number you used.
          No account needed. You can also chat with FixHub and send pictures here.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 rounded-[20px] border border-white/10 bg-white/5 p-4 sm:p-5">
          <div>
            <label htmlFor="track-number" className={labelClass}>Request number</label>
            <input
              id="track-number"
              required
              value={form.requestNumber}
              onChange={(e) => setForm((c) => ({ ...c, requestNumber: e.target.value }))}
              className={inputClass}
              placeholder="RPR-20261230-XXXXXX"
              autoComplete="off"
            />
          </div>
          <div>
            <label htmlFor="track-contact" className={labelClass}>Contact number used at booking</label>
            <input
              id="track-contact"
              required
              value={form.contactNumber}
              onChange={(e) => setForm((c) => ({ ...c, contactNumber: e.target.value }))}
              className={inputClass}
              placeholder="09xx xxx xxxx"
              autoComplete="tel"
              inputMode="tel"
            />
          </div>
          {error ? (
            <div className="rounded-2xl border border-rose-300/20 bg-rose-400/10 p-4 text-sm leading-6 text-rose-50">
              {error}
            </div>
          ) : null}
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-500 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? <LoaderCircle size={16} className="animate-spin" /> : <SearchCheck size={16} />}
            {submitting ? "Checking..." : "Check status"}
          </button>
        </form>

        {repair ? (
          <section className="mt-4 rounded-[20px] border border-white/10 bg-white/5 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-mono text-sm font-semibold text-white">{repair.requestNumber}</p>
                <p className="mt-1 text-sm text-slate-400">
                  {[repair.device?.brand, repair.device?.model || repair.device?.type].filter(Boolean).join(" ")}
                </p>
              </div>
              <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${getRepairStatusTone(repair.status)}`}>
                {getRepairStatusLabel(repair.status)}
              </span>
            </div>
            <p className="mt-4 text-sm leading-6 text-slate-300">{repair.issueDescription}</p>
            {repair.quote?.total > 0 ? (
              <p className="mt-3 rounded-2xl border border-white/10 bg-slate-950/30 p-4 text-sm leading-6 text-slate-200">
                Quote: <span className="font-semibold text-white">₱{Number(repair.quote.total).toLocaleString("en-PH")}</span>
                {repair.quote.status === "pending_customer"
                  ? " - waiting for your approval. Message us or log in to approve before repair starts."
                  : repair.quote.status === "approved"
                    ? " - approved."
                    : ""}
              </p>
            ) : (
              <p className="mt-3 rounded-2xl border border-white/10 bg-slate-950/30 p-4 text-sm leading-6 text-slate-300">
                No quote yet. The final price is confirmed after the unit is checked, before any repair starts.
              </p>
            )}
            {repair.scheduledAt ? (
              <p className="mt-3 text-sm text-slate-300">
                Schedule: <span className="font-medium text-white">{formatRepairDateTime(repair.scheduledAt)}</span>
              </p>
            ) : null}
            {repair.process?.steps?.length ? (
              <div className="mt-5 border-t border-white/10 pt-5">
                <p className="text-sm font-bold text-white">Repair progress</p>
                <p className="mt-1 text-sm text-slate-300">Next: {repair.process.nextAction}</p>
                <ol className="mt-4 flex flex-wrap gap-1.5" aria-label="Repair steps progress">
                  {repair.process.steps.map((step) => {
                    const displayState = step.state === "locked" ? "upcoming" : step.state;
                    const Icon = displayState === "completed" ? CheckCircle2 : displayState === "closed" ? Ban : displayState === "current" ? CircleDot : Circle;
                    return (
                      <li key={step.key} aria-current={displayState === "current" ? "step" : undefined} className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-bold ${
                        displayState === "completed"
                          ? "border-emerald-300/40 bg-emerald-400/15 text-emerald-100"
                          : displayState === "current"
                            ? "border-brand-500 bg-brand-500 text-white"
                            : displayState === "closed"
                              ? "border-rose-300/30 bg-rose-400/10 text-rose-100"
                              : "border-white/10 bg-white/5 text-slate-400"
                      }`}>
                        <Icon size={14} />
                        {step.shortLabel} · {displayState}
                      </li>
                    );
                  })}
                </ol>
                {repair.status === "ready_for_pickup" ? (
                  <p className="mt-2 text-sm leading-6 text-amber-100">
                    {repair.quote?.paymentSettled ? "Payment settled. Claim code is available through your account/chat verification." : "Payment is not settled yet. Your claim code appears after payment is settled."}
                  </p>
                ) : null}
              </div>
            ) : null}
            {repair.publicNote ? (
              <p className="mt-4 rounded-2xl border border-cyan-300/20 bg-cyan-400/10 p-4 text-sm leading-6 text-cyan-50">
                Shop update: {repair.publicNote}
              </p>
            ) : null}
            {repair.etaAt && !["completed", "cancelled", "ready_for_pickup"].includes(repair.status) ? (
              <p className="mt-3 text-sm text-slate-300">
                Target completion (ETA): <span className="font-medium text-white">{formatRepairDateTime(repair.etaAt)}</span>
              </p>
            ) : null}
            {repair.warranty?.hasWarranty ? (
              <p className="mt-3 rounded-2xl border border-white/10 bg-slate-950/30 p-4 text-sm leading-6 text-slate-200">
                Warranty:{" "}
                <span className="font-semibold text-white">
                  {repair.warranty.underWarranty ? "Still under warranty" : "No longer under warranty"}
                </span>
                {repair.warranty.expiresAt ? ` - until ${formatRepairDateTime(repair.warranty.expiresAt, { hour: undefined, minute: undefined })}` : ""}
                {repair.warranty.claimStatus && repair.warranty.claimStatus !== "none"
                  ? ` - claim: ${repair.warranty.claimStatus}`
                  : ""}
              </p>
            ) : null}
            {(repair.photos?.before?.length || repair.photos?.after?.length) ? (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {[["before", "Before"], ["after", "After"]].map(([kind, label]) =>
                  repair.photos?.[kind]?.length ? (
                    <div key={kind}>
                      <p className="text-sm font-semibold text-white">{label}</p>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {repair.photos[kind].map((photo) => (
                          <a key={photo._id || photo.url} href={resolveMediaUrl(photo.url)} target="_blank" rel="noreferrer" className="overflow-hidden rounded-2xl border border-white/10">
                            <img src={resolveMediaUrl(photo.url)} alt={photo.originalName || `${label} repair photo`} className="h-28 w-full object-cover" loading="lazy" />
                          </a>
                        ))}
                      </div>
                    </div>
                  ) : null
                )}
              </div>
            ) : null}
            {repair.timeline?.length ? (
              <ol className="mt-5 space-y-3 border-t border-white/10 pt-5">
                {[...repair.timeline].reverse().map((entry, index) => (
                  <li key={`${entry.createdAt}-${index}`} className="flex gap-3 text-sm">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" />
                    <div>
                      <p className="font-medium text-white">{entry.label}</p>
                      {entry.message ? <p className="text-slate-400">{entry.message}</p> : null}
                      <p className="text-xs text-slate-500">{formatRepairDateTime(entry.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        ) : null}

        {guestSession?.token ? (
          <>
            <GuestRepairChat guestToken={guestSession.token} requestNumber={guestSession.requestNumber} />
            <button
              type="button"
              onClick={() => {
                window.localStorage.removeItem(GUEST_SESSION_KEY);
                setGuestSession(null);
                setRepair(null);
                setForm({ requestNumber: "", contactNumber: "" });
              }}
              className="mt-3 min-h-[44px] text-sm font-medium text-slate-400 underline underline-offset-4"
            >
              Track a different repair
            </button>
          </>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2.5">
          <Link to="/?book=1" className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10">
            <Wrench size={15} /> Book a repair
          </Link>
          <Link to="/estimate" className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10">
            Estimate
          </Link>
          <Link to="/queue" className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10">
            Walk-in queue
          </Link>
          <Link to="/contact" className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10">
            Contact us
          </Link>
        </div>
      </div>
    </main>
  );
}
