import { useState } from "react";
import { Link } from "react-router-dom";
import { LoaderCircle, SearchCheck, Wrench } from "lucide-react";
import api from "../../api/client";
import { formatRepairDateTime, getRepairStatusLabel, getRepairStatusTone } from "../../utils/repairs";

// Public repair tracking (Phase 2): request number + contact number used
// at booking. No account needed.
const inputClass =
  "w-full rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none transition focus:border-brand-500/60";
const labelClass = "mb-1.5 block text-sm font-medium text-slate-200";

export default function TrackRepairPage() {
  const [form, setForm] = useState({ requestNumber: "", contactNumber: "" });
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
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          "Hindi ma-check ngayon. Check your connection and try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="page-shell py-8 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Track repair</p>
        <h1 className="mt-2 text-3xl font-semibold text-white sm:text-4xl">Check your repair status</h1>
        <p className="mt-3 text-sm leading-6 text-slate-400">
          Enter the request number you got when you booked, plus the contact number you used.
          No account needed.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4 rounded-[28px] border border-white/10 bg-white/5 p-5 sm:p-6">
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
          <section className="mt-6 rounded-[28px] border border-white/10 bg-white/5 p-5 sm:p-6">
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
                Wala pang quote. The final price is confirmed after the unit is checked, before any repair starts.
              </p>
            )}
            {repair.scheduledAt ? (
              <p className="mt-3 text-sm text-slate-300">
                Schedule: <span className="font-medium text-white">{formatRepairDateTime(repair.scheduledAt)}</span>
              </p>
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

        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/#book" className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10">
            <Wrench size={15} /> Book a repair
          </Link>
          <Link to="/contact" className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10">
            Contact us
          </Link>
        </div>
      </div>
    </main>
  );
}
