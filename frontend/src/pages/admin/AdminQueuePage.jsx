import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, LoaderCircle, TicketPlus } from "lucide-react";
import api from "../../api/client";
import LoadingScreen from "../../components/common/LoadingScreen";
import {
  OpsNotice,
  OpsPageHead,
  opsCardClass,
  opsError,
  opsGhostBtn,
  opsInputClass,
  opsLabelClass,
  opsPrimaryBtn
} from "../../components/repair/opsUi";

const STATUS_LABELS = { waiting: "Waiting", serving: "Serving", done: "Done", cancelled: "Cancelled" };

export default function AdminQueuePage() {
  const [entries, setEntries] = useState([]);
  const [dateKey, setDateKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState({ customerName: "", contactNumber: "", serviceLabel: "", deviceType: "", note: "" });

  async function load() {
    const { data } = await api.get("/repairs/admin/queue");
    setEntries(data.entries || []);
    setDateKey(data.dateKey || "");
  }

  useEffect(() => {
    load()
      .catch((e) => setError(opsError(e, "Could not load the queue. Please tap Retry.")))
      .finally(() => setLoading(false));
  }, []);

  async function create(event) {
    event.preventDefault();
    if (busy) return;
    if (!form.customerName.trim() && !form.contactNumber.trim() && !form.serviceLabel.trim() && !form.deviceType.trim()) {
      setError("Add at least a name, contact number, service, or device before issuing a queue number.");
      return;
    }
    setBusy("create");
    setError("");
    try {
      const { data } = await api.post("/repairs/admin/queue", form);
      setMessage(data.message);
      setForm({ customerName: "", contactNumber: "", serviceLabel: "", deviceType: "", note: "" });
      await load().catch(() => setError("Saved, but the list could not refresh. Tap Retry - do not save again."));
    } catch (e) {
      setError(opsError(e, "The queue number was not issued. Please try again."));
    } finally {
      setBusy("");
    }
  }

  async function setStatus(entry, status) {
    setBusy(entry._id);
    setError("");
    try {
      await api.patch(`/repairs/admin/queue/${entry._id}`, { status });
      await load();
    } catch (e) {
      setError(opsError(e, "The queue was not updated. Please try again."));
    } finally {
      setBusy("");
    }
  }

  if (loading) return <LoadingScreen label="Loading walk-in queue..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <OpsPageHead
          title="Walk-in queue"
          description={`Today's queue (${dateKey}). The public display shows number and status only, never customer names or contact numbers.`}
        />
        <Link to="/queue" className={opsGhostBtn}>
          <ExternalLink size={15} /> Public queue display
        </Link>
      </div>
      <OpsNotice error={error} message={message} onRetry={() => { setError(""); load().catch((e) => setError(opsError(e, "Still could not load. Please try again."))); }} />

      <form onSubmit={create} className={opsCardClass}>
        <h2 className="text-lg font-semibold text-white">New walk-in</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={opsLabelClass} htmlFor="q-name">Customer name (admin only)</label>
            <input id="q-name" value={form.customerName} onChange={(e) => setForm((c) => ({ ...c, customerName: e.target.value }))} className={opsInputClass} />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="q-contact">Contact number (admin only)</label>
            <input id="q-contact" value={form.contactNumber} onChange={(e) => setForm((c) => ({ ...c, contactNumber: e.target.value }))} className={opsInputClass} inputMode="tel" />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="q-service">Service (shown on the public display)</label>
            <input id="q-service" value={form.serviceLabel} onChange={(e) => setForm((c) => ({ ...c, serviceLabel: e.target.value }))} className={opsInputClass} placeholder="e.g. Phone LCD replacement, Windows installation, custom PC build" />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="q-device">Device type</label>
            <input id="q-device" value={form.deviceType} onChange={(e) => setForm((c) => ({ ...c, deviceType: e.target.value }))} className={opsInputClass} placeholder="phone / laptop / computer" />
          </div>
          <div className="sm:col-span-2">
            <label className={opsLabelClass} htmlFor="q-note">Note (admin only)</label>
            <input id="q-note" value={form.note} onChange={(e) => setForm((c) => ({ ...c, note: e.target.value }))} className={opsInputClass} />
          </div>
        </div>
        <button type="submit" disabled={busy === "create"} className={`${opsPrimaryBtn} mt-4`}>
          {busy === "create" ? <LoaderCircle size={15} className="animate-spin" /> : <TicketPlus size={15} />}
          Issue queue number
        </button>
      </form>

      {entries.length ? (
        <div className="grid gap-3">
          {entries.map((entry) => (
            <article key={entry._id} className="rounded-[24px] border border-white/10 bg-white/5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-500/15 text-xl font-bold text-white">
                    {entry.queueNumber}
                  </span>
                  <div>
                    <p className="font-semibold text-white">
                      {entry.customerName || "Walk-in"} - {STATUS_LABELS[entry.status] || entry.status}
                    </p>
                    <p className="mt-0.5 text-sm text-slate-400">
                      {[entry.serviceLabel, entry.deviceType, entry.contactNumber].filter(Boolean).join(" - ") || "No details"}
                    </p>
                    {entry.note ? <p className="text-sm text-slate-500">{entry.note}</p> : null}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {entry.status !== "serving" && entry.status !== "done" ? (
                    <button type="button" disabled={busy === entry._id} onClick={() => setStatus(entry, "serving")} className={opsPrimaryBtn}>
                      Serve
                    </button>
                  ) : null}
                  {entry.status !== "done" ? (
                    <button type="button" disabled={busy === entry._id} onClick={() => setStatus(entry, "done")} className={opsGhostBtn}>
                      Done
                    </button>
                  ) : null}
                  {entry.status === "waiting" ? (
                    <button type="button" disabled={busy === entry._id} onClick={() => setStatus(entry, "cancelled")} className={opsGhostBtn}>
                      Cancel
                    </button>
                  ) : null}
                  {entry.status === "done" || entry.status === "cancelled" ? (
                    <button type="button" disabled={busy === entry._id} onClick={() => setStatus(entry, "waiting")} className={opsGhostBtn}>
                      Back to waiting
                    </button>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-[24px] border border-dashed border-white/10 px-6 py-14 text-center text-sm text-slate-400">
          No walk-in queue yet today. Issue the first number above.
        </div>
      )}
    </div>
  );
}
