import { useEffect, useState } from "react";
import { LoaderCircle, PackagePlus, Pencil, Search, Trash2 } from "lucide-react";
import api from "../../api/client";
import LoadingScreen from "../../components/common/LoadingScreen";
import { peso } from "../../utils/commerce";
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

const emptyForm = { name: "", variant: "", compatibleModels: "", stock: "0", cost: "0", supplierNote: "", lowStockThreshold: "1", active: true };

export default function AdminInventoryPage() {
  const [parts, setParts] = useState([]);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(query = search) {
    const { data } = await api.get("/repairs/admin/inventory", { params: query ? { q: query } : {} });
    setParts(data.parts || []);
    setLowStockCount(data.lowStockCount || 0);
  }

  useEffect(() => {
    load("")
      .catch((e) => setError(opsError(e, "Could not load the inventory. Please tap Retry.")))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    const body = {
      name: form.name,
      variant: form.variant,
      compatibleModels: form.compatibleModels,
      stock: Number(form.stock || 0),
      cost: Number(form.cost || 0),
      supplierNote: form.supplierNote,
      lowStockThreshold: Number(form.lowStockThreshold || 0),
      active: form.active
    };
    try {
      const { data } = editingId
        ? await api.patch(`/repairs/admin/inventory/${editingId}`, body)
        : await api.post("/repairs/admin/inventory", body);
      setMessage(data.message);
      setForm(emptyForm);
      setEditingId("");
      await load().catch(() => setError("Saved, but the list could not refresh. Tap Retry - do not save again."));
    } catch (e) {
      setError(opsError(e, "The part was not saved. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  function edit(part) {
    setEditingId(part._id);
    setForm({
      name: part.name,
      variant: part.variant || "",
      compatibleModels: (part.compatibleModels || []).join(", "),
      stock: String(part.stock),
      cost: String(part.cost),
      supplierNote: part.supplierNote || "",
      lowStockThreshold: String(part.lowStockThreshold),
      active: part.active
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function remove(part) {
    if (!window.confirm(`Delete ${part.name} from inventory?`)) return;
    setError("");
    try {
      const { data } = await api.delete(`/repairs/admin/inventory/${part._id}`);
      setMessage(data.message);
      await load();
    } catch (e) {
      setError(opsError(e, "The part was not deleted. Please try again."));
    }
  }

  if (loading) return <LoadingScreen label="Loading inventory..." />;

  return (
    <div className="space-y-6">
      <OpsPageHead
        title="Parts inventory"
        description={`Parts, stock, cost, and supplier notes. Admin only; customers never see this.${lowStockCount ? ` ${lowStockCount} item(s) are low on stock.` : ""}`}
      />
      <OpsNotice error={error} message={message} onRetry={() => { setError(""); load().catch((e) => setError(opsError(e, "Still could not load. Please try again."))); }} />

      <form onSubmit={submit} className={opsCardClass}>
        <h2 className="text-lg font-semibold text-white">{editingId ? "Edit part" : "Add part"}</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={opsLabelClass} htmlFor="inv-name">Part name</label>
            <input id="inv-name" required value={form.name} onChange={(e) => setForm((c) => ({ ...c, name: e.target.value }))} className={opsInputClass} placeholder="e.g. LCD Smart 8" />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="inv-variant">Exact variant</label>
            <input id="inv-variant" value={form.variant} onChange={(e) => setForm((c) => ({ ...c, variant: e.target.value }))} className={opsInputClass} placeholder="e.g. with frame / connector type" />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="inv-models">Compatible models (comma separated)</label>
            <input id="inv-models" value={form.compatibleModels} onChange={(e) => setForm((c) => ({ ...c, compatibleModels: e.target.value }))} className={opsInputClass} placeholder="Smart 8, Smart 7" />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="inv-stock">Stock</label>
            <input id="inv-stock" type="number" min="0" value={form.stock} onChange={(e) => setForm((c) => ({ ...c, stock: e.target.value }))} className={opsInputClass} />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="inv-cost">Cost price</label>
            <input id="inv-cost" type="number" min="0" value={form.cost} onChange={(e) => setForm((c) => ({ ...c, cost: e.target.value }))} className={opsInputClass} />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="inv-threshold">Flag as low stock when stock is at or below</label>
            <input id="inv-threshold" type="number" min="0" value={form.lowStockThreshold} onChange={(e) => setForm((c) => ({ ...c, lowStockThreshold: e.target.value }))} className={opsInputClass} />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="inv-supplier">Supplier note</label>
            <input id="inv-supplier" value={form.supplierNote} onChange={(e) => setForm((c) => ({ ...c, supplierNote: e.target.value }))} className={opsInputClass} placeholder="Where bought / supplier price" />
          </div>
        </div>
        <label className="mt-4 flex cursor-pointer items-center gap-3 text-sm text-slate-200">
          <input type="checkbox" checked={form.active} onChange={(e) => setForm((c) => ({ ...c, active: e.target.checked }))} className="h-4 w-4" />
          Active (can be linked to a repair)
        </label>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="submit" disabled={busy} className={opsPrimaryBtn}>
            {busy ? <LoaderCircle size={15} className="animate-spin" /> : <PackagePlus size={15} />}
            {editingId ? "Save changes" : "Add part"}
          </button>
          {editingId ? (
            <button type="button" onClick={() => { setEditingId(""); setForm(emptyForm); }} className={opsGhostBtn}>
              Cancel edit
            </button>
          ) : null}
        </div>
      </form>

      <form
        onSubmit={(e) => { e.preventDefault(); load().catch((err) => setError(opsError(err, "Search failed."))); }}
        className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3"
      >
        <Search size={16} className="shrink-0 text-slate-400" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search part, variant, or compatible model" className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500" />
        <button type="submit" className={opsGhostBtn}>Search</button>
      </form>

      {parts.length ? (
        <div className="grid gap-3">
          {parts.map((part) => (
            <article key={part._id} className="rounded-[24px] border border-white/10 bg-white/5 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-white">
                    {part.name}
                    {part.lowStock ? <span className="ml-2 rounded-full border border-amber-300/30 bg-amber-400/10 px-2 py-0.5 text-xs font-semibold text-amber-100">Low stock</span> : null}
                    {!part.active ? <span className="ml-2 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-xs text-slate-400">Inactive</span> : null}
                  </p>
                  <p className="mt-1 text-sm text-slate-400">
                    Stock {part.stock} - Cost {peso(part.cost)}
                    {part.variant ? ` - Variant: ${part.variant}` : ""}
                    {part.compatibleModels?.length ? ` - Fits: ${part.compatibleModels.join(", ")}` : ""}
                  </p>
                  {part.supplierNote ? <p className="mt-1 text-sm text-slate-500">Supplier: {part.supplierNote}</p> : null}
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => edit(part)} className={opsGhostBtn}><Pencil size={14} /> Edit</button>
                  <button type="button" onClick={() => remove(part)} className={opsGhostBtn}><Trash2 size={14} /> Delete</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-[24px] border border-dashed border-white/10 px-6 py-14 text-center text-sm text-slate-400">
          The inventory is empty. Add the first part above.
        </div>
      )}
    </div>
  );
}
