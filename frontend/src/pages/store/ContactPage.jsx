import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api/client";
import InfoPageShell from "../../components/common/InfoPageShell";
import { useAuth } from "../../context/AuthContext";

export default function ContactPage() {
  const { user } = useAuth();
  const [form, setForm] = useState({ name: "", email: "", message: "" });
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

    try {
      const { data } = await api.post("/contact", form);
      setStatus(data.message || "Your message has been sent.");
      setForm((current) => ({ ...current, message: "" }));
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
            <p className="mt-3 text-lg font-semibold text-white">Aurora, Isabela</p>
            <p className="mt-1 text-sm text-slate-400">Solo repair shop. Drop-off details are confirmed after booking.</p>
          </div>
          <div className="rounded-[28px] border border-white/10 bg-white/5 p-5">
            <p className="text-sm uppercase tracking-[0.28em] text-slate-400">Track a repair</p>
            <Link to="/track-repair" className="mt-3 block text-lg font-semibold text-white hover:text-brand-100">
              Check repair status
            </Link>
            <p className="mt-1 text-sm text-slate-400">Request number plus contact number, no account needed.</p>
          </div>
          <div className="rounded-[28px] border border-white/10 bg-white/5 p-5 text-sm text-slate-300">
            For price questions, include the device brand, model, and the problem. The final price is confirmed after the unit is checked.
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
            <textarea
              required
              rows={8}
              value={form.message}
              onChange={(event) => setForm((current) => ({ ...current, message: event.target.value }))}
              placeholder="Message"
              className="rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none md:col-span-2"
            />
          </div>
          {error && <div className="mt-4 rounded-2xl bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error}</div>}
          {status && <div className="mt-4 rounded-2xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{status}</div>}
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
