import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, LoaderCircle, Pencil, Plus, Trash2 } from "lucide-react";
import api from "../../api/client";
import LoadingScreen from "../../components/common/LoadingScreen";
import { peso } from "../../utils/commerce";
import {
  FALLBACK_REPAIR_SERVICES,
  groupRepairServices,
  repairServiceCategoryLabel
} from "../../utils/repairServices";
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

const emptyForm = { serviceKey: FALLBACK_REPAIR_SERVICES[0].key, deviceType: "", issueKeyword: "", minPrice: "", maxPrice: "", note: "", active: true };

export default function AdminEstimatePage() {
  const [rates, setRates] = useState([]);
  const [services, setServices] = useState(FALLBACK_REPAIR_SERVICES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const { data } = await api.get("/repairs/admin/estimate-rates");
    setRates(data.rates || []);
    setServices(data.services || []);
  }

  useEffect(() => {
    load()
      .catch((e) => setError(opsError(e, "Could not load the estimate rates. Please tap Retry.")))
      .finally(() => setLoading(false));
  }, []);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const body = { ...form, minPrice: Number(form.minPrice), maxPrice: Number(form.maxPrice) };
    if (!Number.isFinite(body.minPrice) || !Number.isFinite(body.maxPrice) || body.minPrice < 0 || body.maxPrice < body.minPrice) {
      setError("Enter a valid price range. Maximum must be at least the minimum.");
      setBusy(false);
      return;
    }
    try {
      const { data } = editingId
        ? await api.patch(`/repairs/admin/estimate-rates/${editingId}`, body)
        : await api.post("/repairs/admin/estimate-rates", body);
      setMessage(data.message);
      setForm(emptyForm);
      setEditingId("");
      await load().catch(() => setError("Saved, but the list could not refresh. Tap Retry - do not save again."));
    } catch (e) {
      setError(opsError(e, "The rate was not saved. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  function edit(rate) {
    setEditingId(rate._id);
    setForm({
      serviceKey: rate.serviceKey,
      deviceType: rate.deviceType || "",
      issueKeyword: rate.issueKeyword || "",
      minPrice: String(rate.minPrice),
      maxPrice: String(rate.maxPrice),
      note: rate.note || "",
      active: rate.active
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function remove(rate) {
    if (!window.confirm("Delete this estimate rate?")) return;
    try {
      const { data } = await api.delete(`/repairs/admin/estimate-rates/${rate._id}`);
      setMessage(data.message);
      await load();
    } catch (e) {
      setError(opsError(e, "The rate was not deleted. Please try again."));
    }
  }

  const serviceLabel = (key) => {
    const label = services.find((s) => s.key === key)?.label || key;
    const category = repairServiceCategoryLabel(key, services);
    return category ? `${category} - ${label}` : label;
  };

  if (loading) return <LoadingScreen label="Loading estimate rates..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <OpsPageHead
          title="Estimate rates"
          description="Price ranges you set yourself. If no rate matches the service/device/issue, the public calculator shows no price; the system never invents one."
        />
        <Link to="/estimate" className={opsGhostBtn}>
          <ExternalLink size={15} /> Public estimate calculator
        </Link>
      </div>
      <OpsNotice error={error} message={message} onRetry={() => { setError(""); load().catch((e) => setError(opsError(e, "Still could not load. Please try again."))); }} />

      <form onSubmit={submit} className={opsCardClass}>
        <h2 className="text-lg font-semibold text-white">{editingId ? "Edit rate" : "Add rate"}</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={opsLabelClass} htmlFor="rate-service">Service</label>
            <select id="rate-service" value={form.serviceKey} onChange={(e) => setForm((c) => ({ ...c, serviceKey: e.target.value }))} className={opsInputClass}>
              {groupRepairServices(services).map((group) => (
                <optgroup key={group.key} label={group.label}>
                  {group.services.map((service) => (
                    <option key={service.key} value={service.key}>{service.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="rate-device">Device type (blank = all)</label>
            <input id="rate-device" value={form.deviceType} onChange={(e) => setForm((c) => ({ ...c, deviceType: e.target.value }))} className={opsInputClass} placeholder="phone / laptop / computer" />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="rate-issue">Issue keyword (blank = all)</label>
            <input id="rate-issue" value={form.issueKeyword} onChange={(e) => setForm((c) => ({ ...c, issueKeyword: e.target.value }))} className={opsInputClass} placeholder="e.g. cracked" />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="rate-note">Note</label>
            <input id="rate-note" value={form.note} onChange={(e) => setForm((c) => ({ ...c, note: e.target.value }))} className={opsInputClass} placeholder="e.g. Depends on the model" />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="rate-min">Min price</label>
            <input id="rate-min" required type="number" min="0" value={form.minPrice} onChange={(e) => setForm((c) => ({ ...c, minPrice: e.target.value }))} className={opsInputClass} />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="rate-max">Max price</label>
            <input id="rate-max" required type="number" min="0" value={form.maxPrice} onChange={(e) => setForm((c) => ({ ...c, maxPrice: e.target.value }))} className={opsInputClass} />
          </div>
        </div>
        <label className="mt-4 flex cursor-pointer items-center gap-3 text-sm text-slate-200">
          <input type="checkbox" checked={form.active} onChange={(e) => setForm((c) => ({ ...c, active: e.target.checked }))} className="h-4 w-4" />
          Active in the public calculator
        </label>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="submit" disabled={busy} className={opsPrimaryBtn}>
            {busy ? <LoaderCircle size={15} className="animate-spin" /> : <Plus size={15} />}
            {editingId ? "Save changes" : "Add rate"}
          </button>
          {editingId ? (
            <button type="button" onClick={() => { setEditingId(""); setForm(emptyForm); }} className={opsGhostBtn}>Cancel edit</button>
          ) : null}
        </div>
      </form>

      {rates.length ? (
        <div className="grid gap-3">
          {rates.map((rate) => (
            <article key={rate._id} className="rounded-[24px] border border-white/10 bg-white/5 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-white">
                    {serviceLabel(rate.serviceKey)} - {peso(rate.minPrice)} to {peso(rate.maxPrice)}
                    {!rate.active ? <span className="ml-2 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-xs text-slate-400">Inactive</span> : null}
                  </p>
                  <p className="mt-1 text-sm text-slate-400">
                    {[rate.deviceType && `Device: ${rate.deviceType}`, rate.issueKeyword && `Issue: "${rate.issueKeyword}"`, rate.note]
                      .filter(Boolean)
                      .join(" - ") || "All devices/issues"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => edit(rate)} className={opsGhostBtn}><Pencil size={14} /> Edit</button>
                  <button type="button" onClick={() => remove(rate)} className={opsGhostBtn}><Trash2 size={14} /> Delete</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-[24px] border border-dashed border-white/10 px-6 py-14 text-center text-sm text-slate-400">
          No estimate rates yet. Until you add one, the public calculator asks customers to have the unit checked first, with no price shown.
        </div>
      )}
    </div>
  );
}
