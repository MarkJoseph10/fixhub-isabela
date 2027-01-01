import { useEffect, useState } from "react";
import { Copy, ExternalLink, Info, LoaderCircle, PackagePlus, RotateCcw, Save, Trash2 } from "lucide-react";
import api from "../../api/client";
import { MediaButtons, validateMediaFile } from "../common/MediaPicker";
import { compressImageFile } from "../../utils/imageCompress";
import { resolveMediaUrl } from "../../utils/media";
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
// linking, job costing, warranty, before/after photos + consent.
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
  const [photoKind, setPhotoKind] = useState("before");
  const [photoUploads, setPhotoUploads] = useState([]); // {id, kind, file, previewUrl, progress, error, replaceUrl}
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

  async function uploadRepairPhoto(item) {
    setPhotoUploads((current) => current.map((entry) => (entry.id === item.id ? { ...entry, error: "", progress: 0 } : entry)));
    try {
      const kind = item.file.type.startsWith("video/") ? "video" : "picture";
      const prepared = kind === "picture" ? await compressImageFile(item.file) : item.file;
      const invalid = validateMediaFile(prepared, kind);
      if (invalid) throw new Error(invalid);
      const payload = new FormData();
      payload.append("attachments", prepared);
      const category = item.kind === "before" ? "before_repair" : "after_repair";
      const { data } = await api.post(`/repairs/${repair._id}/attachments/${category}`, payload, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 120000,
        onUploadProgress: (event) => {
          if (event.total) {
            const progress = Math.round((event.loaded / event.total) * 100);
            setPhotoUploads((current) => current.map((entry) => (entry.id === item.id ? { ...entry, progress } : entry)));
          }
        }
      });
      let repairRequest = data.repairRequest;
      if (item.replaceUrl) {
        const removed = await api.post(`/repairs/${repair._id}/photos/remove`, { kind: item.kind, url: item.replaceUrl });
        repairRequest = removed.data.repairRequest || repairRequest;
      }
      if (repairRequest && onUpdated) onUpdated(repairRequest);
      setMessage(`${item.kind === "before" ? "Before" : "After"} ${kind === "video" ? "video" : "photo"} added.`);
      setPhotoUploads((current) => current.filter((entry) => entry.id !== item.id));
      URL.revokeObjectURL(item.previewUrl);
    } catch (requestError) {
      setPhotoUploads((current) =>
        current.map((entry) =>
          entry.id === item.id ? { ...entry, error: opsError(requestError, requestError?.message || "Upload failed. Please try again.") } : entry
        )
      );
    }
  }

  function queueRepairPhotos(files, kind, replaceUrl = "") {
    const items = files.slice(0, replaceUrl ? 1 : 4).map((file, index) => ({
      id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
      kind,
      file,
      previewUrl: URL.createObjectURL(file),
      progress: 0,
      error: "",
      replaceUrl
    }));
    setPhotoUploads((current) => [...current, ...items]);
    items.forEach((item) => uploadRepairPhoto(item));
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
  const locks = repair.process?.locks || repair.permissions?.locks || {};
  const archived = ["completed", "cancelled", "rejected"].includes(repair.status);
  const paymentSettled = ["paid", "waived"].includes(repair.quote?.paymentStatus);
  const noteBanner = (text) => (
    <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-300/30 bg-amber-400/10 p-3 text-sm leading-6 text-amber-100">
      <Info size={16} className="mt-1 shrink-0" /><span>{text}</span>
    </div>
  );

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
        {locks.publicInfo ? noteBanner("Archived record summary. Reopen with a reason for a correction.") : null}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={opsLabelClass} htmlFor="p3-public-note">Note for the customer</label>
            <textarea
              id="p3-public-note"
              rows={2}
              disabled={Boolean(locks.publicInfo)}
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
              disabled={Boolean(locks.publicInfo)}
              value={publicForm.etaAt}
              onChange={(e) => setPublicForm((c) => ({ ...c, etaAt: e.target.value }))}
              className={opsInputClass}
            />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="p3-messenger">Customer Messenger username/link (admin only)</label>
            <input
              id="p3-messenger"
              disabled={Boolean(locks.publicInfo)}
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
          disabled={busy === "public" || Boolean(locks.publicInfo)}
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

      {show("parts") && (!locks.parts || (repair.partsUsed || []).length) ? (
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
                {!locks.parts ? (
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
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-slate-400">No parts linked yet.</p>
        )}
        {!locks.parts ? (
        <>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_120px_auto]">
          <div>
            <label className={opsLabelClass} htmlFor="p3-part">Inventory part</label>
            <select
              id="p3-part"
              disabled={Boolean(locks.parts)}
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
              disabled={Boolean(locks.parts)}
              value={partForm.quantity}
              onChange={(e) => setPartForm((c) => ({ ...c, quantity: e.target.value }))}
              className={opsInputClass}
            />
          </div>
          <div className="flex items-end">
            <button
              type="button"
              disabled={!partForm.inventoryPartId || busy === "link-part" || Boolean(locks.parts)}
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
        </>
        ) : null}
      </section>
      ) : null}

      {show("costing") ? (
      <section className={opsCardClass}>
        <h2 className="text-xl font-semibold text-white">Job costing / profit</h2>
        {archived ? noteBanner("Archived costing summary.") : repair.status !== "ready_for_pickup" ? noteBanner("Total paid is recorded in the Payment step, so quote payment and costing stay aligned.") : paymentSettled ? noteBanner("Payment settled. Total paid stays as recorded; corrections need Admin reopen with a reason.") : null}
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
            ...(repair.status === "ready_for_pickup" || archived || paymentSettled ? [["totalPaid", "Total paid by customer (₱)"]] : [])
          ].map(([field, label]) => (
            <div key={field}>
              <label className={opsLabelClass} htmlFor={`p3-cost-${field}`}>{label}</label>
              <input
                disabled={archived || (field === "totalPaid" && (repair.status !== "ready_for_pickup" || paymentSettled)) || (field !== "totalPaid" && repair.finalApproval?.status === "approved")}
                id={`p3-cost-${field}`}
                type="number"
                min="0"
                value={costingForm[field]}
                onChange={(e) => setCostingForm((c) => ({ ...c, [field]: e.target.value }))}
                className={opsInputClass}
              />
            </div>
          ))}
          {repair.status === "ready_for_pickup" || archived || paymentSettled ? (
          <div>
            <label className={opsLabelClass} htmlFor="p3-paid-at">Date paid</label>
            <input
              disabled={archived || repair.status !== "ready_for_pickup" || paymentSettled}
              id="p3-paid-at"
              type="date"
              value={costingForm.paidAt}
              onChange={(e) => setCostingForm((c) => ({ ...c, paidAt: e.target.value }))}
              className={opsInputClass}
            />
          </div>
          ) : null}
        </div>
        {!archived ? (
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
        ) : null}
      </section>
      ) : null}

      {show("warranty") && ["ready_for_pickup", "completed"].includes(repair.status) ? (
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
        {repair.status === "completed" ? noteBanner("Completed summary. Only claim status/note can still move.") : null}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={opsLabelClass} htmlFor="p3-w-start">Warranty start</label>
            <input disabled={Boolean(locks.warranty)} id="p3-w-start" type="date" value={warrantyForm.startsAt} onChange={(e) => setWarrantyForm((c) => ({ ...c, startsAt: e.target.value }))} className={opsInputClass} />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="p3-w-end">Warranty end</label>
            <input disabled={Boolean(locks.warranty)} id="p3-w-end" type="date" value={warrantyForm.expiresAt} onChange={(e) => setWarrantyForm((c) => ({ ...c, expiresAt: e.target.value }))} className={opsInputClass} />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="p3-w-days">Or warranty length (days, you set it)</label>
            <input disabled={Boolean(locks.warranty)} id="p3-w-days" type="number" min="0" value={warrantyForm.durationDays} onChange={(e) => setWarrantyForm((c) => ({ ...c, durationDays: e.target.value }))} className={opsInputClass} placeholder="No default" />
          </div>
          <div>
            <label className={opsLabelClass} htmlFor="p3-w-claim">Claim status</label>
            <select disabled={!["ready_for_pickup", "completed"].includes(repair.status)} id="p3-w-claim" value={warrantyForm.claimStatus} onChange={(e) => setWarrantyForm((c) => ({ ...c, claimStatus: e.target.value }))} className={opsInputClass}>
              <option value="none">No claim</option>
              <option value="claimed">Claim filed</option>
              <option value="approved">Claim approved</option>
              <option value="rejected">Claim rejected</option>
              <option value="resolved">Claim resolved</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className={opsLabelClass} htmlFor="p3-w-note">Warranty note (customer-facing)</label>
            <input disabled={Boolean(locks.warranty)} id="p3-w-note" value={warrantyForm.note} onChange={(e) => setWarrantyForm((c) => ({ ...c, note: e.target.value }))} className={opsInputClass} />
          </div>
          <div className="sm:col-span-2">
            <label className={opsLabelClass} htmlFor="p3-w-claim-note">Claim note (admin only)</label>
            <input disabled={!["ready_for_pickup", "completed"].includes(repair.status)} id="p3-w-claim-note" value={warrantyForm.claimNote} onChange={(e) => setWarrantyForm((c) => ({ ...c, claimNote: e.target.value }))} className={opsInputClass} />
          </div>
        </div>
        <button
          type="button"
          disabled={busy === "warranty" || ["cancelled", "rejected"].includes(repair.status)}
          onClick={() =>
            run("warranty", async () =>
              (await api.patch(`/repairs/${repair._id}/warranty`, repair.status === "ready_for_pickup" ? {
                startsAt: warrantyForm.startsAt ? new Date(warrantyForm.startsAt).toISOString() : "",
                expiresAt: warrantyForm.expiresAt ? new Date(warrantyForm.expiresAt).toISOString() : "",
                durationDays: Number(warrantyForm.durationDays || 0),
                claimStatus: warrantyForm.claimStatus,
                claimNote: warrantyForm.claimNote,
                note: warrantyForm.note
              } : {
                claimStatus: warrantyForm.claimStatus,
                claimNote: warrantyForm.claimNote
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
          Tap Add picture, Take photo, or Add video. They appear on public tracking only when customer consent is on.
        </p>
        {archived || repair.status === "ready_for_pickup" ? noteBanner("Photo summary for this step. Earlier photos stay viewable; reopen with a reason for a correction.") : null}
        <div className="mt-4 flex gap-2" role="group" aria-label="Photo kind">
          {[["before", "Before repair"], ["after", "After repair"]].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={photoKind === value}
              onClick={() => setPhotoKind(value)}
              className={photoKind === value
                ? "min-h-[44px] rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white"
                : "min-h-[44px] rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white"}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-3">
          {archived || repair.status === "ready_for_pickup" ? null : <MediaButtons onFiles={(files) => queueRepairPhotos(files, photoKind)} />}
        </div>
        {photoUploads.length ? (
          <ul className="mt-3 space-y-2" aria-label="Uploading repair photos">
            {photoUploads.map((item) => (
              <li key={item.id} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-2.5">
                {item.file.type.startsWith("video/") ? (
                  <video src={item.previewUrl} preload="metadata" className="h-14 w-20 shrink-0 rounded-xl bg-slate-950 object-cover" />
                ) : (
                  <img src={item.previewUrl} alt="" className="h-14 w-20 shrink-0 rounded-xl object-cover" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-200">{item.kind === "before" ? "Before" : "After"} · {item.file.name || "Photo"}</p>
                  {item.error ? (
                    <p role="alert" className="mt-0.5 text-xs leading-5 text-rose-200">{item.error}</p>
                  ) : (
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-950/60" role="progressbar" aria-valuenow={item.progress} aria-valuemin={0} aria-valuemax={100}>
                      <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${Math.max(4, item.progress)}%` }} />
                    </div>
                  )}
                </div>
                {item.error ? (
                  <>
                    <button type="button" onClick={() => uploadRepairPhoto(item)} className={opsGhostBtn}>
                      <RotateCcw size={13} /> Retry
                    </button>
                    <button
                      type="button"
                      aria-label="Remove failed upload"
                      onClick={() => setPhotoUploads((current) => current.filter((entry) => entry.id !== item.id))}
                      className={opsGhostBtn}
                    >
                      <Trash2 size={13} />
                    </button>
                  </>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                    <LoaderCircle size={13} className="animate-spin" /> {item.progress}%
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {[["before", "Before repair", repair.attachments?.beforeRepair || []], ["after", "After repair", repair.attachments?.afterRepair || []]].map(([kind, label, items]) => (
          <div key={kind} className="mt-4">
            <p className="text-sm font-semibold text-white">{label} ({items.length})</p>
            {items.length ? (
              <div className="mt-2 flex flex-wrap gap-3">
                {items.map((item, index) => (
                  <figure key={`${item.url}-${index}`} className="w-28">
                    {item.type === "video" || String(item.mimeType || "").startsWith("video/") ? (
                      <video src={resolveMediaUrl(item.url)} controls preload="metadata" className="h-24 w-28 rounded-2xl border border-white/10 bg-slate-950 object-cover" />
                    ) : (
                      <img src={resolveMediaUrl(item.url)} alt={item.originalName || `${label} photo ${index + 1}`} className="h-24 w-28 rounded-2xl border border-white/10 object-cover" loading="lazy" decoding="async" />
                    )}
                    <figcaption className="mt-1.5 flex flex-wrap gap-1">
                      {archived || repair.status === "ready_for_pickup" ? null : (
                      <label className="inline-flex min-h-[36px] cursor-pointer items-center justify-center rounded-full border border-white/10 bg-slate-950/60 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-white/10">
                        Replace
                        <input
                          disabled={archived || repair.status === "ready_for_pickup"}
                          type="file"
                          accept="image/*,video/*"
                          className="hidden"
                          onChange={(event) => {
                            const files = Array.from(event.target.files || []);
                            event.target.value = "";
                            if (files.length) queueRepairPhotos(files, kind, item.url);
                          }}
                        />
                      </label>
                      )}
                      {archived || repair.status === "ready_for_pickup" ? null : (
                      <button
                        type="button"
                        disabled={busy === `remove-photo-${kind}-${index}`}
                        onClick={() =>
                          run(`remove-photo-${kind}-${index}`, async () =>
                            (await api.post(`/repairs/${repair._id}/photos/remove`, { kind, url: item.url })).data
                          )
                        }
                        className="inline-flex min-h-[36px] items-center justify-center gap-1 rounded-full border border-white/10 bg-slate-950/60 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-white/10 disabled:opacity-50"
                      >
                        <Trash2 size={12} /> Remove
                      </button>
                      )}
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-xs text-slate-500">No {kind} photos yet.</p>
            )}
          </div>
        ))}
        <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/30 p-4">
          <label className="flex cursor-pointer items-start gap-3 text-sm text-slate-200">
            <input
              disabled={["cancelled", "rejected"].includes(repair.status)}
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
            <input disabled={["cancelled", "rejected"].includes(repair.status)} id="p3-consent-note" value={consentForm.note} onChange={(e) => setConsentForm((c) => ({ ...c, note: e.target.value }))} className={opsInputClass} placeholder="e.g. Agreed at the shop, Dec 30" />
          </div>
          <button
            type="button"
            disabled={busy === "consent" || ["cancelled", "rejected"].includes(repair.status)}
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
