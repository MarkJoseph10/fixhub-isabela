import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BadgeCheck,
  CircleAlert,
  Clock3,
  Gavel,
  Heart,
  LoaderCircle,
  Share2,
  Wrench
} from "lucide-react";
import api from "../../api/client";
import { StatusPill, TrustBadges, useNowTick } from "../../components/auction/AuctionCard";
import { apiErrorMessage } from "../../utils/apiError";
import { resolveMediaUrl } from "../../utils/media";
import {
  CATEGORY_LABELS,
  formatCountdown,
  formatDateTime,
  loadWatchlist,
  peso,
  saveWatchlist,
  serverOffsetMs,
  shareAuction
} from "../../utils/auctions";

const inputClass =
  "w-full rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none transition focus:border-brand-500/60";
const labelClass = "mb-1.5 block text-sm font-medium text-slate-200";

// Bidding detail: photos of the actual unit, specs, repair history, test
// results, honest defects, masked bid history, and the bid form. Guest
// bidding (name + contact) by default; signed-in bids are flagged
// verified, and a listing may require an account. The form carries a
// honeypot field + open timestamp for the server bot checks. Countdown
// runs on server time.
export default function BiddingDetailPage() {
  const { id } = useParams();
  const now = useNowTick();
  const [auction, setAuction] = useState(null);
  const [bids, setBids] = useState([]);
  const [offsetMs, setOffsetMs] = useState(0);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [watched, setWatched] = useState(() => loadWatchlist().includes(String(id)));
  const [shareNote, setShareNote] = useState("");
  const [form, setForm] = useState({ name: "", contact: "", messengerName: "", amount: "", website: "" });
  const formStartedAtRef = useRef(Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [bidError, setBidError] = useState("");
  const [bidSuccess, setBidSuccess] = useState("");

  const load = useCallback(
    async (silent = false) => {
      try {
        const { data } = await api.get(`/auctions/${id}`);
        setAuction(data.auction);
        setBids(Array.isArray(data.bids) ? data.bids : []);
        setOffsetMs(serverOffsetMs(data.serverNow));
        setForm((current) => ({
          ...current,
          amount: current.amount || String(data.auction.minimumNextBid || "")
        }));
        setError("");
      } catch (err) {
        if (!silent) setError(apiErrorMessage(err, "Could not load this listing."));
      } finally {
        setLoading(false);
      }
    },
    [id]
  );

  useEffect(() => {
    load();
    // Poll so the current bid and countdown stay fresh without an account.
    const timer = window.setInterval(() => load(true), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  function toggleWatch() {
    const next = !watched;
    setWatched(next);
    const list = loadWatchlist();
    saveWatchlist(next ? [...list, String(id)] : list.filter((entry) => entry !== String(id)));
    api.post(`/auctions/${id}/watch`, { watching: next }).catch(() => {});
  }

  async function handleShare() {
    const result = await shareAuction(auction);
    setShareNote(result === "copied" ? "Share link copied." : result === "shared" ? "Shared." : "");
  }

  async function handleBid(event) {
    event.preventDefault();
    setBidError("");
    setBidSuccess("");
    setSubmitting(true);
    try {
      const { data } = await api.post(`/auctions/${id}/bids`, {
        name: form.name.trim(),
        contact: form.contact.trim(),
        messengerName: form.messengerName.trim(),
        amount: Number(form.amount),
        website: form.website,
        formStartedAt: formStartedAtRef.current
      });
      setAuction(data.auction);
      setOffsetMs(serverOffsetMs(data.serverNow));
      setBidSuccess(data.message);
      setForm((current) => ({ ...current, amount: String(data.auction.minimumNextBid || "") }));
      load(true);
    } catch (err) {
      setBidError(apiErrorMessage(err, "Your bid was not accepted. Please check the amount and try again."));
      load(true);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="page-shell py-16 text-center">
        <LoaderCircle size={22} className="mx-auto animate-spin text-slate-300" />
        <p className="mt-3 text-sm text-slate-300">Loading bidding listing...</p>
      </main>
    );
  }

  if (error || !auction) {
    return (
      <main className="page-shell py-16">
        <div className="fx-card mx-auto max-w-lg rounded-[24px] p-8 text-center">
          <p className="font-semibold text-white">{error || "Listing not found"}</p>
          <Link to="/bidding" className="fx-btn-primary mt-5 !px-5 !py-2.5 text-sm">
            Back to bidding
          </Link>
        </div>
      </main>
    );
  }

  const biddable = auction.status === "live" || auction.status === "ending_soon";
  const photo = auction.photos?.[photoIndex] || auction.photos?.[0];
  const quickAmounts = [0, 100, 200, 500].map((extra) => auction.minimumNextBid + extra);

  return (
    <main className="page-shell py-8 sm:py-12">
      <Link to="/bidding" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-300 hover:text-white">
        <ArrowLeft size={15} /> All bidding listings
      </Link>

      <div className="mt-5 grid items-start gap-6 lg:grid-cols-[1.15fr_1fr]">
        <section>
          <div className="fx-card overflow-hidden rounded-[24px]">
            <div className="relative aspect-[4/3] w-full bg-slate-900/60">
              {photo?.url ? (
                <img loading="lazy" decoding="async" src={resolveMediaUrl(photo.url)} alt={photo.alt || auction.title} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-slate-500">
                  <Gavel size={48} />
                </div>
              )}
              <div className="absolute left-3 top-3 flex gap-1.5">
                <StatusPill status={auction.status} />
                <span className="inline-flex items-center rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
                  {CATEGORY_LABELS[auction.category] || auction.category}
                </span>
              </div>
            </div>
            {auction.photos?.length > 1 ? (
              <div className="flex gap-2 overflow-x-auto p-3">
                {auction.photos.map((entry, index) => (
                  <button
                    key={`${entry.url}-${index}`}
                    type="button"
                    onClick={() => setPhotoIndex(index)}
                    aria-label={`Photo ${index + 1}`}
                    className={`h-16 w-20 shrink-0 overflow-hidden rounded-xl border-2 ${index === photoIndex ? "border-brand-500" : "border-transparent"}`}
                  >
                    <img src={resolveMediaUrl(entry.url)} alt={entry.alt || auction.title} className="h-full w-full object-cover" loading="lazy" decoding="async" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <p className="mt-2 text-xs text-slate-500">Real photos of the actual unit. No sample photos.</p>
          {auction.videoUrl ? (
            <a href={auction.videoUrl} target="_blank" rel="noreferrer" className="fx-acctext mt-2 inline-block text-sm font-semibold underline">
              Watch the actual unit video
            </a>
          ) : null}

          <div className="fx-card mt-5 rounded-[24px] p-5 sm:p-6">
            <h2 className="text-lg font-bold text-white">Condition and repair history</h2>
            {auction.condition ? <p className="mt-2 text-sm leading-6 text-slate-300">{auction.condition}</p> : null}
            {auction.description ? <p className="mt-2 text-sm leading-6 text-slate-300">{auction.description}</p> : null}
            <dl className="mt-4 space-y-3 text-sm">
              {auction.repairedIssue ? (
                <div>
                  <dt className="font-semibold text-white">Repaired issue</dt>
                  <dd className="mt-0.5 leading-6 text-slate-300">{auction.repairedIssue}</dd>
                </div>
              ) : null}
              {auction.repairHistory ? (
                <div>
                  <dt className="font-semibold text-white">What was replaced / done</dt>
                  <dd className="mt-0.5 leading-6 text-slate-300">{auction.repairHistory}</dd>
                </div>
              ) : null}
              {auction.honestDefects ? (
                <div>
                  <dt className="inline-flex items-center gap-1.5 font-semibold text-amber-100">
                    <CircleAlert size={14} /> Honest defects
                  </dt>
                  <dd className="mt-0.5 leading-6 text-slate-300">{auction.honestDefects}</dd>
                </div>
              ) : null}
              {auction.warrantyNote ? (
                <div>
                  <dt className="font-semibold text-white">Warranty</dt>
                  <dd className="mt-0.5 leading-6 text-slate-300">{auction.warrantyNote}</dd>
                </div>
              ) : null}
            </dl>

            {auction.specs?.length ? (
              <>
                <h3 className="mt-6 font-bold text-white">Specs</h3>
                <dl className="mt-2 divide-y divide-white/5 text-sm">
                  {auction.specs.map((spec, index) => (
                    <div key={index} className="flex justify-between gap-4 py-2">
                      <dt className="text-slate-400">{spec.label}</dt>
                      <dd className="text-right font-medium text-slate-100">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : null}

            {auction.testResults?.length ? (
              <>
                <h3 className="mt-6 inline-flex items-center gap-1.5 font-bold text-white">
                  <Wrench size={15} className="fx-acctext" /> Test results
                </h3>
                <ul className="mt-2 divide-y divide-white/5 text-sm">
                  {auction.testResults.map((test, index) => (
                    <li key={index} className="flex justify-between gap-4 py-2">
                      <span className="text-slate-400">{test.label}</span>
                      <span className="inline-flex items-center gap-1 font-medium text-slate-100">
                        <BadgeCheck size={14} className="text-emerald-300" /> {test.result}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        </section>

        <section className="space-y-5">
          <div className="fx-card rounded-[24px] p-5 sm:p-6">
            <h1 className="text-2xl font-bold leading-tight text-white">{auction.title}</h1>
            <div className="mt-3">
              <TrustBadges badges={auction.trustBadges} />
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="fx-stat">
                <p>{auction.status === "sold" ? "Sold for" : auction.currentBid ? "Current bid" : "Starting bid"}</p>
                <span className="v">
                  {peso(auction.status === "sold" ? auction.soldPrice || auction.currentBid || 0 : auction.currentBid || auction.startingBid)}
                </span>
              </div>
              <div className="fx-stat">
                <p>Bids</p>
                <span className="v">{auction.bidCount}</span>
              </div>
            </div>
            <p className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-200">
              <Clock3 size={15} className="fx-acctext" />
              {auction.status === "upcoming"
                ? `Bidding starts ${formatDateTime(auction.startsAt)}`
                : biddable
                  ? `${formatCountdown(auction.endsAt, offsetMs, now)} · ends ${formatDateTime(auction.endsAt)}`
                  : `Bidding ended ${formatDateTime(auction.endsAt)}`}
            </p>
            {auction.reserveMet !== null && biddable ? (
              <p className="mt-1 text-sm text-slate-400">
                {auction.reserveMet ? "Reserve price reached." : "Reserve price not reached yet."}
              </p>
            ) : null}
            <p className="mt-1 text-sm text-slate-400">
              {auction.watchCount || 0} watching · {auction.viewCount || 0} views
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={toggleWatch} aria-pressed={watched} className="fx-btn-ghost flex-1 !px-4 !py-2.5 text-sm">
                <Heart size={15} fill={watched ? "currentColor" : "none"} />
                {watched ? "Watching" : "Watch"}
              </button>
              <button type="button" onClick={handleShare} className="fx-btn-ghost flex-1 !px-4 !py-2.5 text-sm">
                <Share2 size={15} /> Share link
              </button>
            </div>
            {shareNote ? <p className="mt-2 text-xs font-medium text-emerald-200">{shareNote}</p> : null}

            {biddable ? (
              <form onSubmit={handleBid} className="mt-6 border-t border-white/10 pt-5">
                <h2 className="font-bold text-white">Place your bid</h2>
                <p className="mt-1 text-sm leading-6 text-slate-400">
                  {auction.requireAccount ? (
                    <>
                      This listing requires a FixHub account.{" "}
                      <Link to="/auth" className="font-semibold underline">Sign in</Link> first, then bid
                      with your verified account.{" "}
                    </>
                  ) : (
                    "No account needed. Signed-in bids are marked verified. "
                  )}
                  Next bid must be at least {peso(auction.minimumNextBid)}
                  {auction.currentBid ? ` (current bid + ${peso(auction.bidIncrement)})` : ""}. Bidding is a
                  commitment. Winner replies within {auction.winnerReplyHours} hours, then meetup and test
                  before payment.
                </p>
                <div className="mt-4 space-y-3">
                  {/* Honeypot: hidden from people, bots fill it and get rejected server-side. */}
                  <div className="hidden" aria-hidden="true">
                    <label htmlFor="bid-website">Website</label>
                    <input
                      id="bid-website"
                      tabIndex={-1}
                      autoComplete="off"
                      value={form.website}
                      onChange={(event) => setForm({ ...form, website: event.target.value })}
                    />
                  </div>
                  <div>
                    <label htmlFor="bid-name" className={labelClass}>Your name</label>
                    <input
                      id="bid-name"
                      required
                      value={form.name}
                      onChange={(event) => setForm({ ...form, name: event.target.value })}
                      placeholder="Juan Dela Cruz"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="bid-contact" className={labelClass}>Contact number</label>
                    <input
                      id="bid-contact"
                      required
                      inputMode="tel"
                      value={form.contact}
                      onChange={(event) => setForm({ ...form, contact: event.target.value })}
                      placeholder="09xxxxxxxxx"
                      className={inputClass}
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Only FixHub sees your number. It is never shown publicly.
                    </p>
                  </div>
                  <div>
                    <label htmlFor="bid-messenger" className={labelClass}>Messenger name (optional)</label>
                    <input
                      id="bid-messenger"
                      value={form.messengerName}
                      onChange={(event) => setForm({ ...form, messengerName: event.target.value })}
                      placeholder="Your Facebook name"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="bid-amount" className={labelClass}>Your bid (₱)</label>
                    <input
                      id="bid-amount"
                      required
                      type="number"
                      min={auction.minimumNextBid}
                      step={100}
                      value={form.amount}
                      onChange={(event) => setForm({ ...form, amount: event.target.value })}
                      className={inputClass}
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {quickAmounts.map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          onClick={() => setForm({ ...form, amount: String(amount) })}
                          className="fx-chip-btn"
                        >
                          {peso(amount)}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                {bidError ? (
                  <p role="alert" className="mt-4 rounded-2xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
                    {bidError}
                  </p>
                ) : null}
                {bidSuccess ? (
                  <p role="status" className="mt-4 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">
                    {bidSuccess}
                  </p>
                ) : null}
                <button type="submit" disabled={submitting} className="fx-btn-primary mt-4 w-full">
                  {submitting ? <LoaderCircle size={16} className="animate-spin" /> : <Gavel size={16} />}
                  Place bid
                </button>
                <p className="mt-3 text-xs leading-5 text-slate-500">
                  No buy now and no online payment. A bid in the last 2 minutes extends bidding by
                  2 minutes. Bogus bidders are banned.{" "}
                  <Link to="/bidding-rules" className="underline">Full rules</Link>
                </p>
              </form>
            ) : (
              <p className="mt-6 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-300">
                {auction.status === "upcoming"
                  ? "Bidding has not started yet. Watch this listing so you do not miss it."
                  : auction.status === "sold"
                    ? "This unit is sold. See the sold archive for past winning bids."
                    : "Bidding is closed. FixHub will message the highest bidder for meetup."}
              </p>
            )}
          </div>

          <div className="fx-card rounded-[24px] p-5 sm:p-6">
            <h2 className="font-bold text-white">Bid history</h2>
            {bids.length ? (
              <ul className="mt-3 divide-y divide-white/5 text-sm">
                {bids.map((bid, index) => (
                  <li key={bid._id} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="text-slate-300">
                      {bid.bidder}
                      {index === 0 ? (
                        <span className="ml-2 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-100">
                          Highest
                        </span>
                      ) : null}
                      {bid.verifiedAccount ? (
                        <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-400/10 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-100">
                          <BadgeCheck size={11} /> Verified account
                        </span>
                      ) : null}
                      <span className="block text-xs text-slate-500">{formatDateTime(bid.createdAt)}</span>
                    </span>
                    <span className="font-bold text-white">{peso(bid.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-400">No bids yet. Be the first bidder.</p>
            )}
            <p className="mt-3 text-xs text-slate-500">Bidder names are masked. Contact numbers are never shown.</p>
          </div>
        </section>
      </div>
    </main>
  );
}
