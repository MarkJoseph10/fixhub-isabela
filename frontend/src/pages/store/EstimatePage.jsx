import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Calculator, LoaderCircle, Wrench } from "lucide-react";
import api from "../../api/client";
import { peso } from "../../utils/commerce";
import { FALLBACK_REPAIR_SERVICES, groupRepairServices } from "../../utils/repairServices";
import {
  OpsNotice,
  opsError,
  opsGhostBtn,
  opsInputClass,
  opsLabelClass,
  opsPrimaryBtn
} from "../../components/repair/opsUi";

// Public estimate calculator: range only from admin-set rates. No rate =
// no price shown, final price after check-up.
export default function EstimatePage() {
  const [services, setServices] = useState([]);
  const [form, setForm] = useState({ serviceKey: FALLBACK_REPAIR_SERVICES[0].key, deviceType: "phone", issue: "" });
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get("/repairs/options")
      .then(({ data }) => setServices(data.services || []))
      .catch(() => setServices([]));
  }, []);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const { data } = await api.post("/repairs/estimate", form);
      setResult(data.estimate);
    } catch (e) {
      setError(opsError(e, "Could not compute right now. Please check your connection and try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page-shell py-8 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Estimate</p>
        <h1 className="mt-2 text-3xl font-semibold text-white sm:text-4xl">How much is the repair?</h1>
        <p className="mt-3 text-sm leading-6 text-slate-400">
          Pick a service and device. You will see a price range only if one is set; the final price is confirmed after the unit is checked, before any repair starts.
        </p>

        <form onSubmit={submit} className="mt-6 space-y-4 rounded-[28px] border border-white/10 bg-white/5 p-5 sm:p-6">
          <div>
            <label className={opsLabelClass} htmlFor="est-service">Service</label>
            <select id="est-service" value={form.serviceKey} onChange={(e) => setForm((c) => ({ ...c, serviceKey: e.target.value }))} className={opsInputClass}>
              {groupRepairServices(services.length ? services : FALLBACK_REPAIR_SERVICES).map((group) => (
                <optgroup key={group.key} label={group.label}>
                  {group.services.map((service) => (
                    <option key={service.key} value={service.key}>{service.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="est-device">Device type</label>
            <select id="est-device" value={form.deviceType} onChange={(e) => setForm((c) => ({ ...c, deviceType: e.target.value }))} className={opsInputClass}>
              <option value="phone">Phone</option>
              <option value="laptop">Laptop</option>
              <option value="computer">Desktop computer</option>
              <option value="tablet">Tablet</option>
              <option value="">Other</option>
            </select>
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="est-issue">Issue (e.g. cracked phone LCD, Windows install, PC build parts)</label>
            <input id="est-issue" value={form.issue} onChange={(e) => setForm((c) => ({ ...c, issue: e.target.value }))} className={opsInputClass} placeholder="What is the problem?" />
          </div>
          <OpsNotice error={error} />
          <button type="submit" disabled={busy} className={`${opsPrimaryBtn} w-full py-3.5`}>
            {busy ? <LoaderCircle size={16} className="animate-spin" /> : <Calculator size={16} />}
            {busy ? "Checking..." : "Get estimate"}
          </button>
        </form>

        {result ? (
          <section className="mt-6 rounded-[28px] border border-white/10 bg-white/5 p-5 sm:p-6">
            {result.hasEstimate ? (
              <>
                <p className="text-sm text-slate-400">Estimated price range</p>
                <p className="mt-1 text-3xl font-semibold text-white">
                  {peso(result.minPrice)} - {peso(result.maxPrice)}
                </p>
                {result.note ? <p className="mt-2 text-sm text-slate-300">{result.note}</p> : null}
              </>
            ) : (
              <p className="text-sm leading-6 text-slate-200">{result.message}</p>
            )}
            <p className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-400/10 p-4 text-sm leading-6 text-amber-50">
              {result.disclaimer}
            </p>
          </section>
        ) : null}

        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/?book=1" className={opsGhostBtn}><Wrench size={15} /> Book a repair</Link>
          <Link to="/track-repair" className={opsGhostBtn}>Track my repair</Link>
          <Link to="/queue" className={opsGhostBtn}>Walk-in queue</Link>
        </div>
      </div>
    </main>
  );
}
