import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCcw, Wrench } from "lucide-react";
import api from "../../api/client";
import { OpsNotice, opsError, opsGhostBtn } from "../../components/repair/opsUi";

// Public walk-in queue display: numbers and status only. No names, no
// contact numbers - the API never sends them here.
export default function QueuePage() {
  const [queue, setQueue] = useState(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  async function load() {
    setRefreshing(true);
    try {
      const { data } = await api.get("/repairs/queue/public");
      setQueue(data);
      setError("");
    } catch (e) {
      setError(opsError(e, "Could not load the queue right now. Please try again."));
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load();
    const timer = window.setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const nowServing = queue?.nowServing || [];
  const waiting = queue?.waiting || [];
  const done = queue?.done || [];

  return (
    <main className="page-shell py-8 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Walk-in queue</p>
        <h1 className="mt-2 text-3xl font-semibold text-white sm:text-4xl">Shop queue today</h1>
        <p className="mt-3 text-sm leading-6 text-slate-400">
          Only numbers and status are shown here. When your number is being served, please go to the counter.
        </p>
        <div className="mt-4">
          <OpsNotice error={error} onRetry={load} />
        </div>

        <section className="mt-6 rounded-[28px] border border-white/10 bg-white/5 p-5 sm:p-6">
          <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Now serving</p>
          {nowServing.length ? (
            <div className="mt-3 flex flex-wrap gap-3">
              {nowServing.map((entry) => (
                <div key={entry.queueNumber} className="rounded-3xl bg-brand-500 px-6 py-4 text-center">
                  <p className="text-4xl font-bold text-white">{entry.queueNumber}</p>
                  {entry.serviceLabel ? <p className="mt-1 text-xs text-white/85">{entry.serviceLabel}</p> : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-300">{error && !queue ? "Queue status is unavailable right now." : "No one is being served right now."}</p>
          )}
        </section>

        <section className="mt-4 rounded-[28px] border border-white/10 bg-white/5 p-5 sm:p-6">
          <p className="text-xs uppercase tracking-[0.24em] text-slate-400">Waiting ({waiting.length})</p>
          {waiting.length ? (
            <ol className="mt-3 grid gap-2">
              {waiting.map((entry) => (
                <li key={entry.queueNumber} className="flex items-center justify-between rounded-2xl border border-white/10 bg-slate-950/30 px-4 py-3">
                  <span className="text-lg font-semibold text-white">#{entry.queueNumber}</span>
                  <span className="text-sm text-slate-400">{entry.serviceLabel || "Walk-in"}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-sm text-slate-300">{error && !queue ? "Please check again in a moment." : "No one is in line. You can go straight to the shop."}</p>
          )}
          {done.length ? (
            <p className="mt-4 text-sm text-slate-500">
              Done: {done.map((entry) => `#${entry.queueNumber}`).join(", ")}
            </p>
          ) : null}
        </section>

        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={load} disabled={refreshing} className={opsGhostBtn}>
            <RefreshCcw size={15} className={refreshing ? "animate-spin" : ""} /> Refresh
          </button>
          <Link to="/?book=1" className={opsGhostBtn}><Wrench size={15} /> Book a repair</Link>
          <Link to="/estimate" className={opsGhostBtn}>Estimate</Link>
        </div>
      </div>
    </main>
  );
}
