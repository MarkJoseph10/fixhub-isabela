import { useEffect, useState } from "react";
import { Copy, ExternalLink, LoaderCircle, PackagePlus, Save, Trash2 } from "lucide-react";
import api from "../../api/client";
import { peso } from "../../utils/commerce";
import {
  OpsNotice,
  opsCardClass,
  opsError,
  opsGhostBtn,
  opsInputClass,
  opsLabelClass,
  opsPrimaryBtn,
  toDateInputValue,
  toDateTimeInputValue
} from "./opsUi";

const TEMPLATE_LABELS = {
  received: "Unit received",
  checking: "Now checking",
  quote_ready: "Quote ready",
  waiting_parts: "Waiting for parts",
  ready_for_pickup: "Ready for pickup",
  warranty_reminder: "Warranty reminder"
};

// Phase 3 per-repair admin tools: public tracking ETA/note, English
// Messenger templates (copy/open only, never auto-send), inventory part
// linking, job costing, warranty, before/after photo links + consent.
export default function Phase3RepairPanel({ repair, onUpdated, sections }) {
  const show = (key) => !sections || sections.includes(key);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [templates, setTemplates] = useState([]);
  const [messengerUrl, setMessengerUrl] = useState(repair.messengerUrl || "");
  const [copiedKey, setCopiedKey] = useState("");
  const [inventory, setInventory] = useState([]);
  const [publicForm, setPublicForm] = useState({
    publicNote: repair.publicNote || "",
    etaAt: toDateTimeInputValue(repair.etaAt),
    messengerContact: repair.messengerContact || ""
  });
  const [partForm, setPartForm] = useState({ inventoryPartId: "", quantity: "1" });
  const [costingForm, setCostingForm] = useState({
    laborCharge: repair.costing?.laborCharge ?? "",
    otherCost: repair.costing?.otherCost ?? 0,
    totalPaid: repair.costing?.totalPaid || "",
    paidAt: toDateInputValue(repair.costing?.paidAt)
  });
  const [warrantyForm, setWarrantyForm] = useState({
    startsAt: toDateInputValue(repair.warranty?.startsAt),
    expiresAt: toDateInputValue(repair.warranty?.expiresAt),
    durationDays: repair.warranty?.durationDays || "",
    claimStatus: repair.warranty?.claimStatus || "none",
    claimNote: repair.warranty?.claimNote || "",
    note: repair.warranty?.note || ""
  });
  const [photoForm, setPhotoForm] = useState({ kind: "before", url: "", caption: "" });
  const [consentForm, setConsentForm] = useState({
    granted: Boolean(repair.photoConsent?.granted),
    note: repair.photoConsent?.note || ""
  });

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get(`/repairs/${repair._id}/message-templates`),
      api.get("/repairs/admin/inventory")
    ])
      .then(([templatesRes, inventoryRes]) => {
        if (cancelled) return;
        setTemplates(templatesRes.data.templates || []);
        setMessengerUrl(templatesRes.data.messengerUrl || "");
        setInventory((inventoryRes.data.parts || []).filter((part) => part.active));
      })
      .catch((requestError) => {
        if (!cancelled) setError(opsError(requestError, "Could not load the repair tools. Please try again."));
      });
    return () => {
      cancelled = true;
    };
  }, [repair._id]);

  async function run(key, action, successMessage) {
    setBusy(key);
    setError("");
    setMessage("");
    try {
      const data = await action();
      if (data?.repairRequest && onUpdated) onUpdated(data.repairRequest);
      setMessage(data?.message || successMessage);
      return data;
    } catch (requestError) {
      setError(opsError(requestError, "Not saved. Please try again."));
      return null;
    } finally {
      setBusy("");
    }
  }

  async function copyTemplate(template) {
    try {
      await navigator.clipboard.writeText(template.text);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = template.text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }
    setCopiedKey(template.key);
    window.setTimeout(() => setCopiedKey(""), 2000);
  }

  const costing = repair.costing || {};

  return (
    <div className="space-y-6">
      <OpsNotice error={error} message={message} />

      {show("tracking") ? (
      <section className={opsCardClass}>
        <h2 className="text-xl font-semibold text-white">Public tracking (ETA and note)</h2>
        <p className="mt-1 text-sm leading-6 text-slate-400">
          This note is what the customer sees on Track repair, even without an account. It is a public
          status note, not chat. For a conversation, use the chat above; the customer can reply there.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={opsLabelClass} htmlFor="p3-public-note">Note for the customer</label>
            <textarea
              id="p3-public-note"
              rows={2}
              value={publicForm.publicNote}
              onChange={(e) => setPublicForm((c) => ({ ...c, publicNote: e.target.value }))}
              className={opsInputClass}
              placeholder="e.g. Waiting for the LCD; we will update you when it arrives."
            />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="p3-eta">ETA (target completion)</label>
            <input
              id="p3-eta"
              type="datetime-local"
              value={publicForm.etaAt}
              onChange={(e) => setPublicForm((c) => ({ ...c, etaAt: e.target.value }))}
              className={opsInputClass}
            />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="p3-messenger">Customer Messenger username/link (admin only)</label>
            <input
              id="p3-messenger"
              value={publicForm.messengerContact}
              onChange={(e) => setPublicForm((c) => ({ ...c, messengerContact: e.target.value }))}
              className={opsInputClass}
              placeholder="username or m.me/username"
              autoComplete="off"
            />
          </div>
        </div>
        <button
          type="button"
          disabled={busy === "public"}
          onClick={() =>
            run("public", async () => {
              const { data } = await api.patch(`/repairs/${repair._id}/public-info`, {
                publicNote: publicForm.publicNote,
                etaAt: publicForm.etaAt ? new Date(publicForm.etaAt).toISOString() : "",
                messengerContact: publicForm.messengerContact
              });
              setMessengerUrl(data.repairRequest?.messengerUrl || "");
              const templatesRes = await api.get(`/repairs/${repair._id}/message-templates`);
              setTemplates(templatesRes.data.templates || []);
              return data;
            })
          }
          className={`${opsPrimaryBtn} mt-4`}
        >
          {busy === "public" ? <LoaderCircle size={15} className="animate-spin" /> : <Save size={15} />}
          Save tracking update
        </button>
      </section>
      ) : null}

      {show("templates") ? (
      <details className={`fx-more ${opsCardClass}`}>
        <summary className="text-white">
          <span>
            <span className="block text-base font-semibold">Messenger templates (optional)</span>
            <span className="mt-0.5 block text-xs font-normal text-slate-400">
              Minimized. Chat above is the main way to message the customer.
            </span>
          </span>
          <span className="fx-more-chevron" aria-hidden>▾</span>
        </summary>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <p className="text-sm leading-6 text-slate-400">
            One-tap copy, then paste into Messenger. Nothing is auto-sent.
          </p>
          {messengerUrl ? (
            <a href={messengerUrl} target="_blank" rel="noreferrer" className={opsGhostBtn}>
              <ExternalLink size={15} /> Open Messenger
            </a>
          ) : (
            <span className="text-xs leading-5 text-slate-500">
              Add a Messenger username above to get a direct link.
            </span>
          )}
        </div>
        <div className="mt-4 grid gap-3">
          {templates.length ? (
            templates.map((template) => (
              <article key={template.key} className="rounded-2xl border border-white/10 bg-slate-950/30 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white">{TEMPLATE_LABELS[template.key] || template.key}</p>
                  <button type="button" onClick={() => copyTemplate(template)} className={opsGhostBtn}>
                    <Copy size={14} /> {copiedKey === template.key ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="mt-2 text-sm leading-6 text-slate-300">{template.text}</p>
              </article>
            ))
          ) : (
            <p className="text-sm text-slate-400">Loading templates...</p>
          )}
        </div>
      </details>
      ) : null}

      {show("parts") ? (
      <section className={opsCardClass}>
        <h2 className="text-xl font-semibold text-white">Parts from inventory</h2>
        <p className="mt-1 text-sm leading-6 text-slate-400">
          Linking a part deducts it from stock automatically. Removing it returns the stock.
        </p>
        {(repair.partsUsed || []).length ? (
          <ul className="mt-4 grid gap-2">
            {repair.partsUsed.map((part) => (
              <li key={part._id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-slate-950/30 px-4 py-3 text-sm">
                <span className="text-slate-200">
                  {part.name} x{part.quantity} - {peso(Number(part.quantity || 0) * Number(part.cost || 0))}
                  {part.stockDeducted ? <span className="ml-2 text-xs text-emerald-300">stock deducted</span> : null}
                </span>
                <button
                  type="button"
                  disabled={busy === `unlink-${part._id}`}
                  onClick={() =>
                    run(`unlink-${part._id}`, async () => (await api.delete(`/repairs/${repair._id}/parts/${part._id}`)).data)
                  }
                  className={opsGhostBtn}
                >
                  <Trash2 size={14} /> Remove
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-slate-400">No parts linked yet.</p>
        )}
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_120px_auto]">
          <div>
            <label className={opsLabelClass} htmlFor="p3-part">Inventory part</label>
            <select
              id="p3-part"
              value={partForm.inventoryPartId}
              onChange={(e) => setPartForm((c) => ({ ...c, inventoryPartId: e.target.value }))}
              className={opsInputClass}
            >
              <option value="">Choose a part</option>
              {inventory.map((part) => (
                <option key={part._id} value={part._id} disabled={part.stock < 1}>
                  {part.name} (stock {part.stock}, cost {peso(part.cost)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="p3-part-qty">Qty (pcs)</label>
            <input
              id="p3-part-qty"
              type="number"
              min="1"
              value={partForm.quantity}
              onChange={(e) => setPartForm((c) => ({ ...c, quantity: e.target.value }))}
              className={opsInputClass}
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              disabled={!partForm.inventoryPartId || busy === "link-part"}
              onClick={() =>
                run("link-part", async () =>
                  (await api.post(`/repairs/${repair._id}/parts/link`, {
                    inventoryPartId: partForm.inventoryPartId,
                    quantity: Number(partForm.quantity || 1)
                  })).data
                )
              }
              className={opsPrimaryBtn}
            >
              <PackagePlus size={15} /> Link part
            </button>
          </div>
        </div>
        {!inventory.length ? (
          <p className="mt-3 text-sm text-slate-400">
            The inventory is empty. Add parts first in Admin, Inventory.
          </p>
        ) : null}
      </section>
      ) : null}

      {show("costing") ? (
      <section className={opsCardClass}>
        <h2 className="text-xl font-semibold text-white">Job costing / profit</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {[
            ["Parts cost", costing.partsCost],
            ["Other cost", costing.otherCost],
            ["Total paid", costing.totalPaid],
            ["Profit", costing.profit]
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-white/10 bg-slate-950/30 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
              <p className="mt-1 font-semibold text-white">{peso(value || 0)}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {[
            ["laborCharge", "Labor charge (₱)"],
            ["otherCost", "Other cost (₱, transport etc.)"],
            ["totalPaid", "Total paid by customer (₱)"]
          ].map(([field, label]) => (
            <div key={field}>
              <label className={opsLabelClass} htmlFor={`p3-cost-${field}`}>{label}</label>
              <input
                id={`p3-cost-${field}`}
                type="number"
                min="0"
                value={costingForm[field]}
                onChange={(e) => setCostingForm((c) => ({ ...c, [field]: e.target.value }))}
                className={opsInputClass}
              />
            </div>
          ))}
          <div>
            <label className={opsLabelClass} htmlFor="p3-paid-at">Date paid</label>
            <input
              id="p3-paid-at"
              type="date"
              value={costingForm.paidAt}
              onChange={(e) => setCostingForm((c) => ({ ...c, paidAt: e.target.value }))}
              className={opsInputClass}
            />
          </div>
        </div>
        <button
          type="button"
          disabled={busy === "costing"}
          onClick={() =>
            run("costing", async () =>
              (await api.patch(`/repairs/${repair._id}/costing`, {
                laborCharge: costingForm.laborCharge,
                otherCost: Number(costingForm.otherCost || 0),
                totalPaid: costingForm.totalPaid,
                paidAt: costingForm.paidAt ? new Date(costingForm.paidAt).toISOString() : ""
              })).data
            )
          }
          className={`${opsPrimaryBtn} mt-4`}
        >
          <Save size={15} /> Save costing
        </button>
      </section>
      ) : null}

      {show("warranty") ? (
      <section className={opsCardClass}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold text-white">Warranty</h2>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-200">
            {repair.warranty?.underWarranty === true
              ? "Still under warranty"
              : repair.warranty?.underWarranty === false
                ? "No longer under warranty"
                : "No warranty dates yet"}
          </span>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={opsLabelClass} htmlFor="p3-w-start">Warranty start</label>
            <input id="p3-w-start" type="date" value={warrantyForm.startsAt} onChange={(e) => setWarrantyForm((c) => ({ ...c, startsAt: e.target.value }))} className={opsInputClass} />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="p3-w-end">Warranty end</label>
            <input id="p3-w-end" type="date" value={warrantyForm.expiresAt} onChange={(e) => setWarrantyForm((c) => ({ ...c, expiresAt: e.target.value }))} className={opsInputClass} />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="p3-w-days">Or warranty length (days, you set it)</label>
            <input id="p3-w-days" type="number" min="0" value={warrantyForm.durationDays} onChange={(e) => setWarrantyForm((c) => ({ ...c, durationDays: e.target.value }))} className={opsInputClass} placeholder="No default" />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="p3-w-claim">Claim status</label>
            <select id="p3-w-claim" value={warrantyForm.claimStatus} onChange={(e) => setWarrantyForm((c) => ({ ...c, claimStatus: e.target.value }))} className={opsInputClass}>
              <option value="none">No claim</option>
              <option value="claimed">Claim filed</option>
              <option value="approved">Claim approved</option>
              <option value="rejected">Claim rejected</option>
              <option value="resolved">Claim resolved</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className={opsLabelClass} htmlFor="p3-w-note">Warranty note (customer-facing)</label>
            <input id="p3-w-note" value={warrantyForm.note} onChange={(e) => setWarrantyForm((c) => ({ ...c, note: e.target.value }))} className={opsInputClass} />
          </div>
          <div className="sm:col-span-2">
            <label className={opsLabelClass} htmlFor="p3-w-claim-note">Claim note (admin only)</label>
            <input id="p3-w-claim-note" value={warrantyForm.claimNote} onChange={(e) => setWarrantyForm((c) => ({ ...c, claimNote: e.target.value }))} className={opsInputClass} />
          </div>
        </div>
        <button
          type="button"
          disabled={busy === "warranty"}
          onClick={() =>
            run("warranty", async () =>
              (await api.patch(`/repairs/${repair._id}/warranty`, {
                startsAt: warrantyForm.startsAt ? new Date(warrantyForm.startsAt).toISOString() : "",
                expiresAt: warrantyForm.expiresAt ? new Date(warrantyForm.expiresAt).toISOString() : "",
                durationDays: Number(warrantyForm.durationDays || 0),
                claimStatus: warrantyForm.claimStatus,
                claimNote: warrantyForm.claimNote,
                note: warrantyForm.note
              })).data
            )
          }
          className={`${opsPrimaryBtn} mt-4`}
        >
          <Save size={15} /> Save warranty
        </button>
      </section>
      ) : null}

      {show("photos") ? (
      <section className={opsCardClass}>
        <h2 className="text-xl font-semibold text-white">Before / after photos + consent</h2>
        <p className="mt-1 text-sm leading-6 text-slate-400">
          Link a photo here, or upload one in the Media record section below. It appears on public tracking only when customer consent is on.
        </p>
        <details className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-white">More options: add a photo link</summary>
        <div className="mt-4 grid gap-3 sm:grid-cols-[140px_1fr]">
          <div>
            <label className={opsLabelClass} htmlFor="p3-photo-kind">Kind</label>
            <select id="p3-photo-kind" value={photoForm.kind} onChange={(e) => setPhotoForm((c) => ({ ...c, kind: e.target.value }))} className={opsInputClass}>
              <option value="before">Before</option>
              <option value="after">After</option>
            </select>
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="p3-photo-url">Photo link (https)</label>
            <input id="p3-photo-url" value={photoForm.url} onChange={(e) => setPhotoForm((c) => ({ ...c, url: e.target.value }))} className={opsInputClass} placeholder="https://..." />
          </div>
          <div className="sm:col-span-2">
            <label className={opsLabelClass} htmlFor="p3-photo-caption">Caption</label>
            <input id="p3-photo-caption" value={photoForm.caption} onChange={(e) => setPhotoForm((c) => ({ ...c, caption: e.target.value }))} className={opsInputClass} />
          </div>
        </div>
        <button
          type="button"
          disabled={!photoForm.url || busy === "photo"}
          onClick={() =>
            run("photo", async () => {
              const { data } = await api.post(`/repairs/${repair._id}/photos/link`, photoForm);
              setPhotoForm((c) => ({ ...c, url: "", caption: "" }));
              return data;
            })
          }
          className={`${opsPrimaryBtn} mt-4`}
        >
          Add photo link
        </button>
        </details>
        <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/30 p-4">
          <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={consentForm.granted}
              onChange={(e) => setConsentForm((c) => ({ ...c, granted: e.target.checked }))}
              className="mt-1 h-4 w-4"
            />
            <span>
              The customer agreed to show before/after photos on their public tracking page.
            </span>
          </label>
          <div className="mt-3">
            <label className={opsLabelClass} htmlFor="p3-consent-note">Consent note (admin only)</label>
            <input id="p3-consent-note" value={consentForm.note} onChange={(e) => setConsentForm((c) => ({ ...c, note: e.target.value }))} className={opsInputClass} placeholder="e.g. Agreed at the shop, Dec 30" />
          </div>
          <button
            type="button"
            disabled={busy === "consent"}
            onClick={() =>
              run("consent", async () => (await api.patch(`/repairs/${repair._id}/photo-consent`, consentForm)).data)
            }
            className={`${opsGhostBtn} mt-3`}
          >
            <Save size={15} /> Save consent
          </button>
        </div>
      </section>
      ) : null}
    </div>
  );
}
