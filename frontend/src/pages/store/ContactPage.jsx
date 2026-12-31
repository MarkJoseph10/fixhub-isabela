import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api/client";
import InfoPageShell from "../../components/common/InfoPageShell";
import { useAuth } from "../../context/AuthContext";
import { useStoreSettings } from "../../context/StoreSettingsContext";

export default function ContactPage() {
  const { user } = useAuth();
  const { settings } = useStoreSettings();
  const shop = settings.shop || {};
  const facebookUrl = settings.socialLinks?.facebook || "";
  const [form, setForm] = useState({ name: "", email: "", contactNumber: "", requestNumber: "", message: "", website: "" });
  const [reference, setReference] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setForm((current) => ({
      ...current,
      name: current.name || user?.name || "",
      email: current.email || user?.email || ""
    }));
  }, [user?.email, user?.name]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    setStatus("");
    setReference("");

    try {
      const { data } = await api.post("/contact", form);
      setStatus(data.message || "Your message has been sent to FixHub.");
      setReference(data.reference || "");
      setForm((current) => ({ ...current, message: "", requestNumber: "" }));
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to send your message right now.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <InfoPageShell
      eyebrow="Contact"
      title="Talk to FixHub Isabela"
      description="Ask about a repair, a price range, or your repair status. Include your request number if you already booked."
    >
      <div className="grid gap-6 xl:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="rounded-[28px] border border-brand-400/20 bg-brand-500/10 p-5 text-sm text-brand-50">
            Use this page for repair questions, price-range inquiries, or follow-ups. If you already booked, include your request number (RPR-...) so we can find your repair faster.
          </div>
          <div className="rounded-[28px] border border-white/10 bg-white/5 p-5">
            <p className="text-sm uppercase tracking-[0.28em] text-slate-400">Location</p>
            <p className="mt-3 text-lg font-semibold text-white">{shop.addressLine || shop.location || "Aurora, Isabela"}</p>
            {shop.addressLine && shop.location ? (
              <p className="mt-1 text-sm text-slate-400">{shop.location}</p>
            ) : null}
            {shop.hours ? <p className="mt-1 text-sm text-slate-400">{shop.hours}</p> : null}
            <p className="mt-1 text-sm text-slate-400">Solo repair shop. Drop-off details are confirmed after booking.</p>
          </div>
          {(facebookUrl || shop.messengerUrl || shop.contactNumber || shop.supportEmail) && (
            <div className="rounded-[28px] border border-white/10 bg-white/5 p-5">
              <p className="text-sm uppercase tracking-[0.28em] text-slate-400">Message us</p>
              <div className="mt-3 flex flex-col gap-2 text-sm">
                {shop.messengerUrl ? (
                  <a href={shop.messengerUrl} target="_blank" rel="noreferrer" className="font-semibold text-white hover:text-brand-100">
                    Messenger
                  </a>
                ) : null}
                {facebookUrl ? (
                  <a href={facebookUrl} target="_blank" rel="noreferrer" className="font-semibold text-white hover:text-brand-100">
                    Facebook Page
                  </a>
                ) : null}
                {shop.contactNumber ? (
                  <a href={`tel:${shop.contactNumber.replace(/[^+0-9]/g, "")}`} className="text-slate-200 hover:text-white">
                    {shop.contactNumber}
                  </a>
                ) : null}
                {shop.supportEmail ? (
                  <a href={`mailto:${shop.supportEmail}`} className="break-all text-slate-200 hover:text-white">
                    {shop.supportEmail}
                  </a>
                ) : null}
              </div>
            </div>
          )}
          <div className="rounded-[28px] border border-white/10 bg-white/5 p-5">
            <p className="text-sm uppercase tracking-[0.28em] text-slate-400">Track a repair</p>
            <Link to="/track-repair" className="mt-3 block text-lg font-semibold text-white hover:text-brand-100">
              Check repair status
            </Link>
            <p className="mt-1 text-sm text-slate-400">Request number plus contact number, no account needed.</p>
          </div>
          <div className="rounded-[28px] border border-white/10 bg-white/5 p-5 text-sm text-slate-300">
            For price questions, include the device brand, model, and the problem. The final price is confirmed after the unit is checked.
            {shop.priceNote ? <p className="mt-2">{shop.priceNote}</p> : null}
            {shop.gcash?.number ? (
              <p className="mt-2">
                GCash: {shop.gcash.accountName ? `${shop.gcash.accountName} - ` : ""}{shop.gcash.number}
              </p>
            ) : null}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="rounded-[28px] border border-white/10 bg-white/5 p-6">
          <p className="text-sm uppercase tracking-[0.28em] text-slate-400">Contact form</p>
          <h2 className="mt-2 text-2xl font-semibold text-white">Send a message</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <input
              required
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              placeholder="Name"
              className="rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none"
            />
            <input
              required
              type="email"
              value={form.email}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              placeholder="Email"
              className="rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none"
            />
            <input
              value={form.contactNumber}
              onChange={(event) => setForm((current) => ({ ...current, contactNumber: event.target.value }))}
              placeholder="Contact number (optional)"
              inputMode="tel"
              autoComplete="tel"
              className="rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none"
            />
            <input
              value={form.requestNumber}
              onChange={(event) => setForm((current) => ({ ...current, requestNumber: event.target.value }))}
              placeholder="Request number if booked (optional, e.g. RPR-...)"
              autoComplete="off"
              className="rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none"
            />
            <input
              value={form.website}
              onChange={(event) => setForm((current) => ({ ...current, website: event.target.value }))}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="hidden"
            />
            <textarea
              required
              rows={8}
              value={form.message}
              onChange={(event) => setForm((current) => ({ ...current, message: event.target.value }))}
              placeholder="Message"
              className="rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none md:col-span-2"
            />
          </div>
          {error && <div className="mt-4 rounded-2xl bg-rose-500/10 px-4 py-3 text-sm text-rose-200" role="alert">{error} Your message was not sent.</div>}
          {status && (
            <div className="mt-4 rounded-2xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200" role="status">
              {status}
              {reference ? <span className="mt-1 block font-semibold">Reference: {reference}</span> : null}
              <span className="mt-1 block text-emerald-100/80">
                Keep your reference. Replies go to your email; if you booked a repair, you can also
                follow the chat on the track page.
              </span>
            </div>
          )}
          <button
            disabled={submitting}
            className="mt-6 rounded-2xl bg-brand-500 px-5 py-3 font-semibold text-white transition duration-300 hover:bg-brand-600 disabled:opacity-60"
          >
            {submitting ? "Sending..." : "Send message"}
          </button>
        </form>
      </div>
    </InfoPageShell>
  );
}
