import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import AdminPageNav from "../../components/admin/AdminPageNav";
import {
  Ban,
  Copy,
  Eye,
  Gavel,
  Heart,
  LoaderCircle,
  Pencil,
  Plus,
  Share2,
  Trash2,
  Upload
} from "lucide-react";
import api from "../../api/client";
import { StatusPill } from "../../components/auction/AuctionCard";
import { apiErrorMessage } from "../../utils/apiError";
import { resolveMediaUrl } from "../../utils/media";
import {
  CATEGORY_LABELS,
  auctionShareUrl,
  formatDateTime,
  peso
} from "../../utils/auctions";

const inputClass =
  "w-full rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-2.5 text-sm text-white outline-none transition focus:border-brand-500/60";
const labelClass = "mb-1.5 block text-sm font-medium text-slate-200";

const EMPTY_FORM = {
  title: "",
  category: "phone",
  brand: "",
  model: "",
  condition: "",
  description: "",
  repairedIssue: "",
  repairHistory: "",
  honestDefects: "",
  warrantyNote: "",
  specsText: "",
  testResultsText: "",
  photoUrlsText: "",
  videoUrl: "",
  startingBid: "1000",
  reservePrice: "",
  startsAt: "",
  endsAt: "",
  winnerReplyHours: "24",
  requireAccount: false,
  status: "live"
};

const WINNER_STATUS_LABELS = {
  pending_contact: "Waiting for winner reply",
  confirmed: "Winner confirmed",
  no_reply: "Winner did not reply",
  declined: "Winner declined",
  sold: "Sold"
};

function toLocalInput(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function pairsToText(pairs, valueKey) {
  return (pairs || []).map((pair) => `${pair.label}: ${pair[valueKey]}`).join("\n");
}

function textToPairs(text, valueKey) {
  return String(text || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const splitAt = line.indexOf(":");
      if (splitAt === -1) return { label: line, [valueKey]: "" };
      return { label: line.slice(0, splitAt).trim(), [valueKey]: line.slice(splitAt + 1).trim() };
    });
}

// Admin bidding: create/edit listings (photos, specs, condition, repair
// history, starting bid, end date MJ sets, hidden reserve), dashboard
// stats, winner contact, void bid, ban bidder, cancel/relist/mark sold,
// and copy-only message templates. Nothing is auto-sent.
export default function AdminBiddingPage({ view = "list" }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { id: routeId } = useParams();
  const initRef = useRef("");
  const [auctions, setAuctions] = useState([]);
  const [stats, setStats] = useState(null);
  const [bans, setBans] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const showForm = view === "new" || view === "edit";
  const [detail, setDetail] = useState(null); // { auction, bids, templates }
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(location.state?.message || "");

  const load = useCallback(async () => {
    try {
      const [{ data }, bansResponse] = await Promise.all([
        api.get("/auctions/admin"),
        api.get("/auctions/admin/bans")
      ]);
      setAuctions(Array.isArray(data.auctions) ? data.auctions : []);
      setStats(data.stats || null);
      setBans(Array.isArray(bansResponse.data.bans) ? bansResponse.data.bans : []);
      setError("");
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load bidding listings."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const key = `${view}:${routeId || ""}`;
    if (initRef.current === key) return;
    if (view === "new") {
      initRef.current = key;
      startCreate();
    } else if (view === "edit" && routeId && auctions.length) {
      const auction = auctions.find((item) => String(item._id) === String(routeId));
      initRef.current = key;
      if (auction) startEdit(auction);
      else setError("That listing was not found. It may have been removed.");
    } else if (view === "detail" && routeId) {
      initRef.current = key;
      openDetail(routeId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, routeId, auctions]);

  const endingSoonCount = stats?.byStatus?.ending_soon || 0;
  const liveCount = (stats?.byStatus?.live || 0) + endingSoonCount;
  const unsoldEnded = useMemo(
    () => auctions.filter((auction) => auction.status === "ended"),
    [auctions]
  );

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function startCreate() {
    const ends = new Date(Date.now() + 7 * 86400000);
    setForm({ ...EMPTY_FORM, startsAt: toLocalInput(new Date()), endsAt: toLocalInput(ends) });
    setEditingId(null);
    setNotice("");
    setError("");
  }

  function startEdit(auction) {
    setForm({
      title: auction.title || "",
      category: auction.category || "phone",
      brand: auction.brand || "",
      model: auction.model || "",
      condition: auction.condition || "",
      description: auction.description || "",
      repairedIssue: auction.repairedIssue || "",
      repairHistory: auction.repairHistory || "",
      honestDefects: auction.honestDefects || "",
      warrantyNote: auction.warrantyNote || "",
      specsText: pairsToText(auction.specs, "value"),
      testResultsText: pairsToText(auction.testResults, "result"),
      photoUrlsText: (auction.photos || []).map((photo) => photo.url).join("\n"),
      videoUrl: auction.videoUrl || "",
      startingBid: String(auction.startingBid || 1000),
      reservePrice: auction.reservePrice ? String(auction.reservePrice) : "",
      startsAt: toLocalInput(auction.startsAt),
      endsAt: toLocalInput(auction.endsAt),
      winnerReplyHours: String(auction.winnerReplyHours || 24),
      requireAccount: Boolean(auction.requireAccount),
      status: auction.storedStatus === "draft" ? "draft" : "live"
    });
    setEditingId(auction._id);
    setNotice("");
    setError("");
  }

  async function handlePhotoUpload(event) {
    const files = [...(event.target.files || [])];
    if (!files.length) return;
    setUploading(true);
    setError("");
    try {
      const urls = [];
      for (const file of files.slice(0, 12)) {
        const payload = new FormData();
        payload.append("image", file);
        const { data } = await api.post("/uploads", payload, {
          headers: { "Content-Type": "multipart/form-data" }
        });
        if (data.url) urls.push(data.url);
      }
      if (!urls.length) throw new Error("Upload returned no photo URL. Paste photo URLs instead.");
      setForm((current) => ({
        ...current,
        photoUrlsText: [current.photoUrlsText, ...urls].filter(Boolean).join("\n")
      }));
      setNotice(`${urls.length} photo(s) uploaded. Use real photos of the actual unit only.`);
    } catch (err) {
      setError(apiErrorMessage(err, "Photo upload failed. You can paste photo URLs instead."));
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function handleSave(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const payload = {
      title: form.title.trim(),
      category: form.category,
      brand: form.brand.trim(),
      model: form.model.trim(),
      condition: form.condition.trim(),
      description: form.description.trim(),
      repairedIssue: form.repairedIssue.trim(),
      repairHistory: form.repairHistory.trim(),
      honestDefects: form.honestDefects.trim(),
      warrantyNote: form.warrantyNote.trim(),
      specs: textToPairs(form.specsText, "value"),
      testResults: textToPairs(form.testResultsText, "result"),
      photos: form.photoUrlsText.split("\n").map((url) => url.trim()).filter(Boolean).map((url) => ({ url, alt: form.title.trim() })),
      videoUrl: form.videoUrl.trim(),
      startingBid: Number(form.startingBid),
      reservePrice: form.reservePrice === "" ? null : Number(form.reservePrice),
      startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : undefined,
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : undefined,
      winnerReplyHours: Number(form.winnerReplyHours),
      requireAccount: Boolean(form.requireAccount),
      status: form.status
    };
    try {
      const { data } = editingId
        ? await api.patch(`/auctions/admin/${editingId}`, payload)
        : await api.post("/auctions/admin", payload);
      navigate(editingId ? `/admin/bidding/${editingId}` : "/admin/bidding", {
        state: { message: data.message || "Saved." }
      });
    } catch (err) {
      setError(apiErrorMessage(err, "Could not save the listing."));
    } finally {
      setSaving(false);
    }
  }

  async function runAction(auction, action, extra = {}) {
    setError("");
    setNotice("");
    try {
      const { data } = await api.post(`/auctions/admin/${auction._id}/action`, { action, ...extra });
      setNotice(data.message || "Done.");
      await load();
      if (view === "detail") {
        if (data.templates && data.auction) {
          setDetail((current) => ({ ...current, auction: data.auction, templates: data.templates }));
        } else {
          await openDetail(auction._id);
        }
      }
    } catch (err) {
      setError(apiErrorMessage(err, "Action failed."));
    }
  }

  function confirmAction(auction, action, message, extra = {}) {
    if (window.confirm(message)) runAction(auction, action, extra);
  }

  function relist(auction) {
    const days = window.prompt("Relist for how many days from now?", "7");
    if (!days) return;
    const count = Number(days);
    if (!Number.isFinite(count) || count < 1) {
      setError("Relist must run at least 1 day. Bidding is long-term (minimum 24 hours).");
      return;
    }
    runAction(auction, "relist", { endsAt: new Date(Date.now() + count * 86400000).toISOString() });
  }

  async function openDetail(auctionOrId) {
    const auctionId = typeof auctionOrId === "string" ? auctionOrId : auctionOrId._id;
    setError("");
    try {
      const { data } = await api.get(`/auctions/admin/${auctionId}`);
      setDetail(data);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load bids for this listing."));
    }
  }

  async function voidBid(bid) {
    if (!window.confirm(`Void the ${peso(bid.amount)} bid from ${bid.bidderName}?`)) return;
    try {
      const { data } = await api.post(`/auctions/admin/${detail.auction._id}/bids/${bid._id}/void`, {
        reason: "Voided by admin"
      });
      setNotice(data.message);
      await load();
      await openDetail(detail.auction._id);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not void the bid."));
    }
  }

  async function banBidder(bid) {
    if (!window.confirm(`Ban ${bid.bidderName} (${bid.contact}) from bidding?`)) return;
    try {
      const { data } = await api.post("/auctions/admin/bans", { bidId: bid._id, reason: "Bogus bidding" });
      setNotice(data.message);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not ban this bidder."));
    }
  }

  async function unban(ban) {
    try {
      const { data } = await api.delete("/auctions/admin/bans", { data: { contact: ban.contact } });
      setNotice(data.message);
      await load();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not remove the ban."));
    }
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`${label} copied. Paste it in Messenger. Nothing was auto-sent.`);
    } catch {
      setError("Copy failed. Select the text and copy it manually.");
    }
  }

  if (loading) {
    return (
      <main className="py-16 text-center">
        <LoaderCircle size={22} className="mx-auto animate-spin text-slate-300" />
        <p className="mt-3 text-sm text-slate-300">Loading bidding admin...</p>
      </main>
    );
  }

  return (
    <main className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="fx-eyebrow">Admin</p>
          <h1 className="mt-1 text-2xl font-bold text-white sm:text-3xl">
            {view === "new" ? "New bidding listing" : view === "edit" ? "Edit listing" : view === "detail" ? (detail?.auction?.title || "Listing detail") : view === "bans" ? "Banned bidders" : "Bidding"}
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-400">
            {view === "list"
              ? "Long-term bidding, no buy now. Starting minimum ₱1,000, next bid at least +₱100. Tap a listing for bids and winner actions."
              : view === "detail"
                ? "Bids, winner contact, and copy-only message templates for this listing."
                : view === "bans"
                  ? "Bidders blocked from placing bids. Remove a ban to let them bid again."
                  : "Title, photos, starting bid, and end date are the main fields. Unit details and advanced options are collapsed below."}
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/bidding" className="fx-btn-ghost !px-4 !py-2.5 text-sm">
            <Eye size={15} /> Public page
          </Link>
          {view === "list" ? (
            <Link to="/admin/bidding/new" className="fx-btn-primary !px-4 !py-2.5 text-sm">
              <Plus size={15} /> New listing
            </Link>
          ) : null}
        </div>
      </div>

      {error ? (
        <p role="alert" className="rounded-2xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">{error}</p>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">{notice}</p>
      ) : null}

      {view !== "list" ? (
        <AdminPageNav backTo="/admin/bidding" backLabel="All listings" ariaLabel="Bidding pages" items={[
          { to: "/admin/bidding", label: "Listings", end: true },
          { to: "/admin/bidding/new", label: "New listing" },
          { to: "/admin/bidding/bans", label: `Banned bidders${bans.length ? ` (${bans.length})` : ""}` }
        ]} />
      ) : (
        <AdminPageNav ariaLabel="Bidding pages" items={[
          { to: "/admin/bidding", label: "Listings", end: true },
          { to: "/admin/bidding/new", label: "New listing" },
          { to: "/admin/bidding/bans", label: `Banned bidders${bans.length ? ` (${bans.length})` : ""}` }
        ]} />
      )}

      {view === "list" && stats ? (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Bidding dashboard">
          <div className="fx-stat"><p>Live listings</p><span className="v">{liveCount}</span><p className="!normal-case !tracking-normal">{endingSoonCount} ending soon</p></div>
          <div className="fx-stat"><p>Total bids</p><span className="v">{stats.totalBids}</span><p className="!normal-case !tracking-normal">{stats.totalViews} views · {stats.totalWatchers} watchers</p></div>
          <div className="fx-stat"><p>Sold</p><span className="v">{stats.soldCount} · {peso(stats.soldTotal)}</span><p className="!normal-case !tracking-normal">Conversion {stats.conversionRate === null ? "—" : `${stats.conversionRate}%`} of finished</p></div>
          <div className="fx-stat"><p>Best category</p><span className="v">{stats.bestCategory ? CATEGORY_LABELS[stats.bestCategory] : "—"}</span><p className="!normal-case !tracking-normal">{unsoldEnded.length} ended unsold, ready to relist</p></div>
        </section>
      ) : null}

      {showForm ? (
        <form onSubmit={handleSave} className="fx-card rounded-[24px] p-5 sm:p-6">
          <h2 className="text-lg font-bold text-white">{editingId ? "Edit listing" : "New bidding listing"}</h2>
          <p className="mt-1 text-sm text-slate-400">
            Real photos of the actual unit only. Disclose the repaired issue and honest defects.
            Reserve price is hidden from bidders.
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="auction-title" className={labelClass}>Title</label>
              <input id="auction-title" required value={form.title} onChange={(e) => update("title", e.target.value)} placeholder="Infinix Smart 8 4GB/128GB" className={inputClass} />
            </div>
            <div>
              <label htmlFor="auction-category" className={labelClass}>Category</label>
              <select id="auction-category" value={form.category} onChange={(e) => update("category", e.target.value)} className={inputClass}>
                {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <p className={labelClass}>Status (tap one)</p>
              <div className="flex gap-2">
                {[["live", "Live"], ["draft", "Draft (hidden)"]].map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={form.status === value} onClick={() => update("status", value)}
                    className={form.status === value ? "min-h-[44px] rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white" : "min-h-[44px] rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white"}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <details className="rounded-2xl border border-white/10 bg-white/5 p-4 sm:col-span-2">
              <summary className="cursor-pointer text-sm font-semibold text-white">Unit details (optional, but honest details help bidding)</summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="auction-brand" className={labelClass}>Brand</label>
              <input id="auction-brand" value={form.brand} onChange={(e) => update("brand", e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="auction-model" className={labelClass}>Model</label>
              <input id="auction-model" value={form.model} onChange={(e) => update("model", e.target.value)} className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="auction-condition" className={labelClass}>Condition</label>
              <input id="auction-condition" value={form.condition} onChange={(e) => update("condition", e.target.value)} placeholder="Used, good. Battery health strong." className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="auction-description" className={labelClass}>Description</label>
              <textarea id="auction-description" rows={3} value={form.description} onChange={(e) => update("description", e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="auction-repaired" className={labelClass}>Repaired issue</label>
              <input id="auction-repaired" value={form.repairedIssue} onChange={(e) => update("repairedIssue", e.target.value)} placeholder="LCD replaced" className={inputClass} />
            </div>
            <div>
              <label htmlFor="auction-warranty" className={labelClass}>Warranty (if offered)</label>
              <input id="auction-warranty" value={form.warrantyNote} onChange={(e) => update("warrantyNote", e.target.value)} placeholder="Blank until you set the warranty for this unit" className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="auction-history" className={labelClass}>Repair history: what was replaced, parts used</label>
              <textarea id="auction-history" rows={2} value={form.repairHistory} onChange={(e) => update("repairHistory", e.target.value)} className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="auction-defects" className={labelClass}>Honest defects</label>
              <textarea id="auction-defects" rows={2} value={form.honestDefects} onChange={(e) => update("honestDefects", e.target.value)} placeholder="Small scratch on the back cover. No other issues." className={inputClass} />
            </div>
            <div>
              <label htmlFor="auction-specs" className={labelClass}>Specs, one per line (Label: value)</label>
              <textarea id="auction-specs" rows={4} value={form.specsText} onChange={(e) => update("specsText", e.target.value)} placeholder={"RAM / Storage: 4GB / 128GB\nBattery: 5000mAh"} className={inputClass} />
            </div>
            <div>
              <label htmlFor="auction-tests" className={labelClass}>Test results, one per line (Label: result)</label>
              <textarea id="auction-tests" rows={4} value={form.testResultsText} onChange={(e) => update("testResultsText", e.target.value)} placeholder={"LCD: Pass\nBattery: Pass\nCamera: Pass\nCharging: Pass"} className={inputClass} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="auction-photos" className={labelClass}>Photo URLs, one per line (actual unit only)</label>
              <textarea id="auction-photos" rows={3} value={form.photoUrlsText} onChange={(e) => update("photoUrlsText", e.target.value)} className={inputClass} />
              <label className="fx-btn-ghost mt-2 cursor-pointer !px-4 !py-2 text-sm">
                {uploading ? <LoaderCircle size={15} className="animate-spin" /> : <Upload size={15} />}
                Upload photos
                <input type="file" accept="image/*" multiple className="hidden" onChange={handlePhotoUpload} />
              </label>
              {form.photoUrlsText.trim() ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {form.photoUrlsText.split("\n").map((url) => url.trim()).filter(Boolean).map((url) => (
                    <img key={url} src={resolveMediaUrl(url)} alt="Listing photo preview" className="h-16 w-20 rounded-xl object-cover" />
                  ))}
                </div>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="auction-video" className={labelClass}>Video link of actual unit (optional)</label>
              <input id="auction-video" value={form.videoUrl} onChange={(e) => update("videoUrl", e.target.value)} placeholder="https://..." className={inputClass} />
            </div>
              </div>
            </details>
            <div>
              <label htmlFor="auction-starting" className={labelClass}>Starting bid (₱, minimum 1,000)</label>
              <input id="auction-starting" required type="number" min={1000} step={100} value={form.startingBid} onChange={(e) => update("startingBid", e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="auction-ends" className={labelClass}>Bidding ends (you set the duration)</label>
              <input id="auction-ends" required type="datetime-local" value={form.endsAt} onChange={(e) => update("endsAt", e.target.value)} className={inputClass} />
            </div>
            <details className="rounded-2xl border border-white/10 bg-white/5 p-4 sm:col-span-2">
              <summary className="cursor-pointer text-sm font-semibold text-white">Advanced options (reserve, start time, winner reply, account rule)</summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="auction-reserve" className={labelClass}>Reserve price (₱, hidden, optional)</label>
              <input id="auction-reserve" type="number" min={0} step={100} value={form.reservePrice} onChange={(e) => update("reservePrice", e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="auction-starts" className={labelClass}>Bidding starts</label>
              <input id="auction-starts" type="datetime-local" value={form.startsAt} onChange={(e) => update("startsAt", e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="auction-reply" className={labelClass}>Winner reply deadline (hours, you set this per listing)</label>
              <input id="auction-reply" type="number" min={1} max={168} value={form.winnerReplyHours} onChange={(e) => update("winnerReplyHours", e.target.value)} className={inputClass} />
              <p className="mt-1 text-xs text-slate-500">
                Starts when you start winner contact or offer the next bidder. Locked after the first bid.
              </p>
            </div>
            <div className="flex items-start gap-3 pt-6">
              <input
                id="auction-require-account"
                type="checkbox"
                checked={form.requireAccount}
                onChange={(e) => update("requireAccount", e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0"
              />
              <label htmlFor="auction-require-account" className="text-sm text-slate-200">
                Require a FixHub account to bid
                <span className="block text-xs leading-5 text-slate-500">
                  Off: guests bid with name + contact (flagged unverified for you). On: only signed-in
                  accounts can bid on this listing. Locked after the first bid.
                </span>
              </label>
            </div>
              </div>
            </details>
            <p className="text-xs leading-5 text-slate-500 sm:col-span-2">
              Live listings must run at least 24 hours from start (long-term bidding). Shorter
              listings can be saved as draft only.
            </p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="submit" disabled={saving} className="fx-btn-primary !px-5 !py-2.5 text-sm">
              {saving ? <LoaderCircle size={15} className="animate-spin" /> : <Gavel size={15} />}
              {editingId ? "Save changes" : "Create listing"}
            </button>
            <Link to={editingId ? `/admin/bidding/${editingId}` : "/admin/bidding"} className="fx-btn-ghost !px-5 !py-2.5 text-sm">
              Cancel
            </Link>
          </div>
        </form>
      ) : null}

      {view === "list" || view === "detail" ? (
      <section className="space-y-3" aria-label="All bidding listings">
        {(view === "detail" ? auctions.filter((a) => String(a._id) === String(routeId)) : auctions).length ? (view === "detail" ? auctions.filter((a) => String(a._id) === String(routeId)) : auctions).map((auction) => (
          <article key={auction._id} className="fx-card rounded-[24px] p-4 sm:p-5">
            <div className="flex flex-wrap items-start gap-4">
              {auction.photos?.[0]?.url ? (
                <img src={resolveMediaUrl(auction.photos[0].url)} alt={auction.title} className="h-20 w-24 shrink-0 rounded-2xl object-cover" />
              ) : (
                <div className="flex h-20 w-24 shrink-0 items-center justify-center rounded-2xl bg-slate-900/60 text-slate-500"><Gavel size={26} /></div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold text-white">{auction.title}</h2>
                  <StatusPill status={auction.status} />
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{CATEGORY_LABELS[auction.category]}</span>
                  {auction.requireAccount ? (
                    <span className="rounded-full border border-sky-400/40 bg-sky-400/10 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-100">Account required</span>
                  ) : null}
                  {auction.winnerStatus ? (
                    <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-100">
                      {WINNER_STATUS_LABELS[auction.winnerStatus] || auction.winnerStatus}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-slate-300">
                  {auction.status === "sold"
                    ? `Sold for ${peso(auction.soldPrice || 0)}`
                    : auction.currentBid
                      ? `Current bid ${peso(auction.currentBid)} · ${auction.bidCount} bids`
                      : `Starting bid ${peso(auction.startingBid)} · no bids yet`}
                  {auction.reservePrice ? ` · reserve ${peso(auction.reservePrice)} (${auction.reserveMet ? "met" : "not met"})` : ""}
                </p>
                <p className="mt-0.5 text-sm text-slate-400">
                  Ends {formatDateTime(auction.endsAt)} · {auction.viewCount || 0} views · {auction.watchCount || 0} watchers
                </p>
                {auction.winner ? (
                  <p className="mt-1 text-sm text-slate-200">
                    {auction.offeredBidId ? "Offered to" : "Highest bidder"}: <strong>{auction.winner.name}</strong> · {auction.winner.contact}
                    {" · "}{auction.winner.verifiedAccount ? "verified account" : "guest (unverified)"}
                    {auction.winner.messengerName ? ` · Messenger: ${auction.winner.messengerName}` : ""}
                    {auction.nextBidder ? ` · Next: ${auction.nextBidder.name} (${peso(auction.nextBidder.amount)}, ${auction.nextBidder.verifiedAccount ? "verified" : "guest"})` : ""}
                  </p>
                ) : null}
                {auction.winnerStatus === "pending_contact" && auction.winnerDeadlineAt ? (
                  <p className="mt-0.5 text-sm text-amber-100">
                    Reply deadline: {formatDateTime(auction.winnerDeadlineAt)} ({auction.winnerReplyHours}h window)
                  </p>
                ) : null}
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {view === "list" ? (
                <Link to={`/admin/bidding/${auction._id}`} className="fx-chip-btn"><Gavel size={13} /> Bids &amp; winner</Link>
              ) : null}
              {auction.storedStatus !== "sold" && auction.storedStatus !== "cancelled" ? (
                <Link to={`/admin/bidding/${auction._id}/edit`} className="fx-chip-btn"><Pencil size={13} /> Edit</Link>
              ) : null}
              <button type="button" onClick={() => copyText(auctionShareUrl(auction._id), "Share link")} className="fx-chip-btn"><Share2 size={13} /> Copy share link</button>
              {view === "detail" ? (
              <>
              {auction.status === "live" || auction.status === "ending_soon" ? (
                <button type="button" onClick={() => confirmAction(auction, "end_early", `End bidding early for "${auction.title}"?`)} className="fx-chip-btn">End early</button>
              ) : null}
              {auction.storedStatus !== "sold" && auction.storedStatus !== "cancelled" ? (
                <button type="button" onClick={() => confirmAction(auction, "mark_sold", `Mark "${auction.title}" as sold${auction.winner ? ` to ${auction.winner.name} for ${peso(auction.winner.amount)}` : ""}?`)} className="fx-chip-btn">Mark sold</button>
              ) : null}
              {auction.status === "ended" && auction.winner && !auction.winnerStatus ? (
                <button type="button" onClick={() => confirmAction(auction, "contact_winner", `Start winner contact for "${auction.title}"? ${auction.winner.name} gets ${auction.winnerReplyHours} hours to reply. You message them manually.`)} className="fx-chip-btn">Start winner contact</button>
              ) : null}
              {auction.winnerStatus === "pending_contact" ? (
                <>
                  <button type="button" onClick={() => confirmAction(auction, "confirm_winner", `Mark ${auction.winner?.name || "the winner"} as confirmed?`)} className="fx-chip-btn">Winner confirmed</button>
                  <button type="button" onClick={() => confirmAction(auction, "mark_winner_no_reply", "Mark the winner as no reply? You can then offer the next bidder.")} className="fx-chip-btn">No reply</button>
                  <button type="button" onClick={() => confirmAction(auction, "mark_winner_declined", "Mark the winner as declined? You can then offer the next bidder.")} className="fx-chip-btn">Declined</button>
                </>
              ) : null}
              {auction.winnerStatus === "confirmed" ? (
                <button type="button" onClick={() => confirmAction(auction, "mark_winner_declined", "Winner backed out after confirming? Mark declined, then offer the next bidder.")} className="fx-chip-btn">Backed out</button>
              ) : null}
              {["no_reply", "declined"].includes(auction.winnerStatus) && auction.nextBidder ? (
                <button type="button" onClick={() => confirmAction(auction, "offer_next", `Offer "${auction.title}" to ${auction.nextBidder.name} at ${peso(auction.nextBidder.amount)}? They get ${auction.winnerReplyHours} hours to reply. You message them manually.`)} className="fx-chip-btn">Offer to next bidder</button>
              ) : null}
              <button type="button" onClick={() => relist(auction)} className="fx-chip-btn">Relist</button>
              {auction.storedStatus !== "cancelled" && auction.storedStatus !== "sold" ? (
                <button type="button" onClick={() => confirmAction(auction, "cancel", `Cancel "${auction.title}"? It will be hidden from the public page.`)} className="fx-chip-btn"><Trash2 size={13} /> Cancel listing</button>
              ) : null}
              </>
              ) : null}
            </div>

            {view === "detail" && detail?.auction?._id === auction._id ? (
              <div className="mt-4 border-t border-white/10 pt-4">
                <h3 className="font-bold text-white">Bids (admin only, contacts visible here)</h3>
                {detail.bids.length ? (
                  <ul className="mt-2 divide-y divide-white/5 text-sm">
                    {detail.bids.map((bid) => (
                      <li key={bid._id} className="flex flex-wrap items-center gap-2 py-2.5">
                        <span className="min-w-0 flex-1 text-slate-200">
                          <strong>{bid.bidderName}</strong> · {bid.contact}
                          <span className={`ml-2 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${bid.verifiedAccount ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-100" : "border-white/15 bg-white/5 text-slate-300"}`}>
                            {bid.verifiedAccount ? "Verified account" : "Guest"}
                          </span>
                          {bid.messengerName ? ` · ${bid.messengerName}` : ""}
                          <span className="block text-xs text-slate-500">
                            {formatDateTime(bid.createdAt)}{bid.status === "voided" ? ` · voided (${bid.voidReason})` : ""}
                          </span>
                        </span>
                        <span className={`font-bold ${bid.status === "voided" ? "text-slate-500 line-through" : "text-white"}`}>{peso(bid.amount)}</span>
                        {bid.status === "valid" ? (
                          <button type="button" onClick={() => voidBid(bid)} className="fx-chip-btn">Void bid</button>
                        ) : null}
                        <button type="button" onClick={() => banBidder(bid)} className="fx-chip-btn"><Ban size={13} /> Ban</button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-slate-400">No bids yet.</p>
                )}
                <h3 className="mt-5 font-bold text-white">Message templates (copy only, never auto-sent)</h3>
                <div className="mt-2 space-y-3">
                  {detail.templates.map((template) => (
                    <div key={template.key} className="rounded-2xl border border-white/10 bg-white/5 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-white">{template.label}</p>
                        <button type="button" onClick={() => copyText(template.text, template.label)} className="fx-chip-btn">
                          <Copy size={13} /> Copy
                        </button>
                      </div>
                      <p className="mt-1.5 text-sm leading-6 text-slate-300">{template.text}</p>
                    </div>
                  ))}
                </div>
                <Link to="/admin/bidding" className="fx-btn-ghost mt-4 !px-4 !py-2 text-sm">Back to listings</Link>
              </div>
            ) : null}
          </article>
        )) : (
          <div className="fx-card rounded-[24px] p-8 text-center">
            <Gavel size={32} className="mx-auto text-slate-500" />
            <p className="mt-3 font-semibold text-white">{view === "detail" ? "Listing not found" : "No bidding listings yet"}</p>
            <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-400">
              {view === "detail"
                ? "This listing may have been removed, or the link is wrong."
                : "Create the first listing with real photos of the actual unit, honest condition, and the end date you want."}
            </p>
            <Link to={view === "detail" ? "/admin/bidding" : "/admin/bidding/new"} className="fx-btn-primary mt-4 !px-5 !py-2.5 text-sm">
              <Plus size={15} /> {view === "detail" ? "Back to listings" : "New listing"}
            </Link>
          </div>
        )}
      </section>
      ) : null}

      {view === "bans" ? (
        bans.length ? (
        <section className="fx-card rounded-[24px] p-5" aria-label="Banned bidders">
          <h2 className="inline-flex items-center gap-2 font-bold text-white"><Ban size={16} /> Banned bidders</h2>
          <ul className="mt-3 divide-y divide-white/5 text-sm">
            {bans.map((ban) => (
              <li key={ban._id} className="flex flex-wrap items-center gap-2 py-2.5">
                <span className="flex-1 text-slate-200">
                  <strong>{ban.bidderName || "Bidder"}</strong> · {ban.contact}
                  <span className="block text-xs text-slate-500">{ban.reason}</span>
                </span>
                <button type="button" onClick={() => unban(ban)} className="fx-chip-btn">Remove ban</button>
              </li>
            ))}
          </ul>
        </section>
        ) : (
          <div className="fx-card rounded-[24px] p-8 text-center text-sm text-slate-400">
            No banned bidders. Ban a bogus bidder from a listing detail page.
          </div>
        )
      ) : null}

      {view === "list" ? (
      <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
        <Heart size={12} /> Watchlists are saved on each buyer's device. Guest bidding by default
        (account required only per listing), no auto-bid, no alerts, no deposit, no GCash, no
        delivery in this version.
      </p>
      ) : null}
    </main>
  );
}
