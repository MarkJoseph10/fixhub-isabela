import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  BadgeCheck,
  BellRing,
  ChevronDown,
  CircleAlert,
  Clock3,
  Expand,
  Eye,
  Gavel,
  Heart,
  LoaderCircle,
  Share2,
  Trophy,
  Wrench,
  X
} from "lucide-react";
import api from "../../api/client";
import { StatusPill, TrustBadges, useNowTick } from "../../components/auction/AuctionCard";
import { apiErrorMessage } from "../../utils/apiError";
import { resolveMediaUrl } from "../../utils/media";
import {
  CATEGORY_LABELS,
  formatCountdown,
  formatDateTime,
  loadDeviceToken,
  loadGuestIdentity,
  loadMyBids,
  loadWatchlist,
  peso,
  saveGuestIdentity,
  saveMyBid,
  saveWatchlist,
  serverOffsetMs,
  shareAuction,
  watchlistAlerts
} from "../../utils/auctions";

const inputClass =
  "w-full rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-white outline-none transition focus:border-brand-500/60";
const labelClass = "mb-1.5 block text-sm font-medium text-slate-200";

// Swipe/slide photo gallery with dots + thumbnails and tap-to-full-view.
// Scroll-snap does the sliding, so it stays smooth on low-end phones.
function PhotoGallery({ auction, photoIndex, setPhotoIndex, onOpenFull }) {
  const trackRef = useRef(null);
  const photos = auction.photos?.length ? auction.photos : [null];

  function handleScroll(event) {
    const track = event.currentTarget;
    if (!track.clientWidth) return;
    const index = Math.round(track.scrollLeft / track.clientWidth);
    if (index !== photoIndex && index >= 0 && index < photos.length) setPhotoIndex(index);
  }

  function goTo(index) {
    const track = trackRef.current;
    if (track) track.scrollTo({ left: index * track.clientWidth, behavior: "smooth" });
    setPhotoIndex(index);
  }

  return (
    <div className="fx-card overflow-hidden rounded-[24px]">
      <div className="relative">
        <div
          ref={trackRef}
          onScroll={handleScroll}
          className="fx-gallery"
          aria-label="Unit photos, swipe to see more"
        >
          {photos.map((photo, index) => (
            <div key={photo ? `${photo.url}-${index}` : "empty"} className="relative aspect-[4/3] w-full bg-slate-900/60">
              {photo?.url ? (
                <button
                  type="button"
                  onClick={() => onOpenFull(index)}
                  className="block h-full w-full"
                  aria-label={`View photo ${index + 1} full screen`}
                >
                  <img
                    src={resolveMediaUrl(photo.url)}
                    alt={photo.alt || auction.title}
                    className="h-full w-full object-cover"
                    loading={index === 0 ? "eager" : "lazy"}
                    decoding="async"
                    draggable={false}
                  />
                </button>
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-500">
                  <Gavel size={48} />
                  <span className="text-sm font-semibold">Photos coming soon</span>
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap gap-1.5 bg-gradient-to-b from-black/55 to-transparent p-3 pb-8">
          <StatusPill status={auction.status} />
          <span className="inline-flex items-center rounded-full border border-white/25 bg-black/55 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
            {CATEGORY_LABELS[auction.category] || auction.category}
          </span>
        </div>
        {photos[0] ? (
          <button
            type="button"
            onClick={() => onOpenFull(photoIndex)}
            aria-label="View photos full screen"
            className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1.5 text-xs font-bold text-white"
          >
            <Expand size={13} /> {photoIndex + 1} / {photos.length}
          </button>
        ) : null}
      </div>
      {photos.length > 1 ? (
        <>
          <div className="fx-gallery-dots" aria-label="Photo position">
            {photos.map((photo, index) => (
              <button
                key={`dot-${index}`}
                type="button"
                onClick={() => goTo(index)}
                aria-label={`Go to photo ${index + 1}`}
                aria-current={index === photoIndex}
                className={index === photoIndex ? "is-active" : ""}
              />
            ))}
          </div>
          <div className="flex gap-2 overflow-x-auto p-3 pt-1.5">
            {photos.map((photo, index) => (
              <button
                key={`thumb-${photo.url}-${index}`}
                type="button"
                onClick={() => goTo(index)}
                aria-label={`Photo ${index + 1}`}
                aria-pressed={index === photoIndex}
                className={`h-16 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                  index === photoIndex ? "border-brand-500" : "border-transparent opacity-70"
                }`}
              >
                <img
                  src={resolveMediaUrl(photo.url)}
                  alt={photo.alt || auction.title}
                  className="h-full w-full object-cover"
                  loading="lazy"
                  decoding="async"
                />
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

function FullViewGallery({ auction, startIndex, onClose }) {
  const trackRef = useRef(null);
  const [index, setIndex] = useState(startIndex);
  const photos = auction.photos || [];

  useEffect(() => {
    const track = trackRef.current;
    if (track) track.scrollLeft = startIndex * track.clientWidth;
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [startIndex, onClose]);

  return (
    <div className="fx-lightbox" role="dialog" aria-modal="true" aria-label="Unit photos full view">
      <div className="flex items-center justify-between gap-3 pb-2">
        <p className="min-w-0 truncate text-sm font-bold text-white">
          {auction.title} · {index + 1} / {photos.length}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close full view"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white"
        >
          <X size={20} />
        </button>
      </div>
      <div
        ref={trackRef}
        onScroll={(event) => {
          const track = event.currentTarget;
          if (track.clientWidth) setIndex(Math.round(track.scrollLeft / track.clientWidth));
        }}
        className="fx-gallery"
      >
        {photos.map((photo, i) => (
          <div key={`${photo.url}-${i}`} className="flex h-full items-center">
            <img src={resolveMediaUrl(photo.url)} alt={photo.alt || auction.title} draggable={false} />
          </div>
        ))}
      </div>
      <p className="pt-2 text-center text-xs text-slate-400">Swipe to see the other photos of the actual unit.</p>
    </div>
  );
}

// Minimized secondary section: title + one-line summary, tap to expand.
function DetailSection({ title, summary, icon: Icon, tone = "", defaultOpen = false, children }) {
  return (
    <details open={defaultOpen} className="fx-card fx-more rounded-[20px] px-4 py-1 sm:px-5">
      <summary>
        <span className={`flex min-w-0 items-center gap-2 ${tone}`}>
          {Icon ? <Icon size={16} className="shrink-0" /> : null}
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-bold text-white">{title}</span>
            {summary ? (
              <span className="block truncate text-xs font-medium text-slate-400">{summary}</span>
            ) : null}
          </span>
        </span>
        <ChevronDown size={17} className="fx-more-chevron shrink-0 text-slate-400" />
      </summary>
      <div className="border-t border-white/10 py-3.5">{children}</div>
    </details>
  );
}

// Bidding detail (watcher visuals Jan 1, 2027): swipe gallery, big bid
// numbers, sticky bid bar on phones, minimized condition/defects/repair/
// test sections, quick bid choices, guest name + contact only (remembered
// on the device). Countdown runs on server time; polling keeps the bid
// fresh without resetting the form or gallery.
export default function BiddingDetailPage() {
  const { id } = useParams();
  const now = useNowTick();
  const [auction, setAuction] = useState(null);
  const [bids, setBids] = useState([]);
  const [offsetMs, setOffsetMs] = useState(0);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [fullViewIndex, setFullViewIndex] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [watched, setWatched] = useState(() => loadWatchlist().includes(String(id)));
  const [shareNote, setShareNote] = useState("");
  const [form, setForm] = useState(() => ({
    ...loadGuestIdentity(),
    messengerName: "",
    amount: "",
    website: ""
  }));
  const formStartedAtRef = useRef(Date.now());
  const amountRef = useRef(null);
  const bidFormRef = useRef(null);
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
    const timer = window.setInterval(() => load(true), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  function toggleWatch() {
    const next = !watched;
    setWatched(next);
    const list = loadWatchlist();
    saveWatchlist(next ? [...list, String(id)] : list.filter((entry) => entry !== String(id)));
    setAuction((current) =>
      current
        ? { ...current, watchCount: Math.max(0, (current.watchCount || 0) + (next ? 1 : -1)) }
        : current
    );
    api
      .post(`/auctions/${id}/watch`, { watching: next, deviceToken: loadDeviceToken() })
      .then(({ data }) => {
        if (typeof data.watchCount === "number") {
          setAuction((current) => (current ? { ...current, watchCount: data.watchCount } : current));
        }
      })
      .catch(() => {});
  }

  async function handleShare() {
    const result = await shareAuction(auction);
    setShareNote(result === "copied" ? "Share link copied." : result === "shared" ? "Shared." : "");
  }

  function scrollToBidForm() {
    bidFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => amountRef.current?.focus({ preventScroll: true }), 450);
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
        formStartedAt: formStartedAtRef.current,
        deviceToken: loadDeviceToken()
      });
      setAuction(data.auction);
      setOffsetMs(serverOffsetMs(data.serverNow));
      setBidSuccess(data.message);
      // Remember guest identity + this bid on the device for prefill and
      // outbid/winner alerts, and auto-watch the listing.
      saveGuestIdentity(form.name.trim(), form.contact.trim());
      saveMyBid(id, Number(form.amount));
      if (!watched) {
        setWatched(true);
        saveWatchlist([...loadWatchlist(), String(id)]);
      }
      setForm((current) => ({ ...current, amount: String(data.auction.minimumNextBid || "") }));
      load(true);
    } catch (err) {
      setBidError(apiErrorMessage(err, "Your bid was not accepted. Please check the amount and try again."));
      load(true);
    } finally {
      setSubmitting(false);
    }
  }

  const alerts = useMemo(
    () => (auction ? watchlistAlerts([auction], loadMyBids()) : []),
    [auction]
  );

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
  const quickChoices = [
    { label: "Min", amount: auction.minimumNextBid },
    { label: "+₱100", amount: auction.minimumNextBid + 100 },
    { label: "+₱200", amount: auction.minimumNextBid + 200 },
    { label: "+₱500", amount: auction.minimumNextBid + 500 }
  ];
  const timeLabel =
    auction.status === "upcoming"
      ? `Starts ${formatDateTime(auction.startsAt)}`
      : biddable
        ? formatCountdown(auction.endsAt, offsetMs, now)
        : `Ended ${formatDateTime(auction.endsAt)}`;
  const testPass = (auction.testResults || []).filter((test) =>
    /pass|ok|good|working/i.test(test.result || "")
  ).length;

  return (
    <main className="page-shell pb-56 pt-4 sm:py-10 sm:pb-56 lg:pb-12">
      <Link to="/bidding" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-slate-300 hover:text-white">
        <ArrowLeft size={15} /> All bidding listings
      </Link>

      {alerts.length ? (
        <div className="mt-3 space-y-2" aria-label="Your alerts for this listing">
          {alerts.map((alert) => (
            <p
              key={alert.kind}
              role="status"
              className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm ${
                alert.kind === "winner"
                  ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-50"
                  : alert.kind === "outbid"
                    ? "border-rose-400/40 bg-rose-400/10 text-rose-50"
                    : "border-amber-400/40 bg-amber-400/10 text-amber-50"
              }`}
            >
              {alert.kind === "winner" ? (
                <Trophy size={17} className="mt-0.5 shrink-0" />
              ) : (
                <BellRing size={17} className="mt-0.5 shrink-0" />
              )}
              <span>
                <strong>{alert.title}. </strong>
                {alert.message}
              </span>
            </p>
          ))}
        </div>
      ) : null}

      <div className="mt-4 grid items-start gap-5 lg:grid-cols-[1.15fr_1fr]">
        <section className="min-w-0">
          <PhotoGallery
            auction={auction}
            photoIndex={photoIndex}
            setPhotoIndex={setPhotoIndex}
            onOpenFull={setFullViewIndex}
          />
          <p className="mt-2 text-xs text-slate-500">
            Real photos of the actual unit. Swipe for more, tap a photo for full view. No sample photos.
          </p>
          {auction.videoUrl ? (
            /youtube\.com|youtu\.be|vimeo\.com|facebook\.com/i.test(auction.videoUrl) ? (
              // Legacy listings saved before the Add video button may
              // point at an external video page; keep those watchable.
              <a href={auction.videoUrl} target="_blank" rel="noreferrer" className="fx-acctext mt-2 inline-block text-sm font-semibold underline">
                Watch the actual unit video
              </a>
            ) : (
              <video
                src={resolveMediaUrl(auction.videoUrl)}
                controls
                preload="metadata"
                playsInline
                className="mt-3 w-full rounded-[24px] border border-white/10 bg-slate-950"
                aria-label="Video of the actual unit"
              />
            )
          ) : null}
        </section>

        <section className="min-w-0 space-y-4 lg:row-span-2">
          <div className="fx-card rounded-[24px] p-5 sm:p-6">
            <h1 className="text-2xl font-bold leading-tight text-white">{auction.title}</h1>
            <div className="mt-3">
              <TrustBadges badges={auction.trustBadges} />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="fx-bid-box">
                <p>{auction.status === "sold" ? "Sold for" : auction.currentBid ? "Current bid" : "Starting bid"}</p>
                <span>
                  {peso(
                    auction.status === "sold"
                      ? auction.soldPrice || auction.currentBid || 0
                      : auction.currentBid || auction.startingBid
                  )}
                </span>
              </div>
              <div className="fx-bid-box">
                <p>{biddable ? "Next bid at least" : "Bidding"}</p>
                <span>{biddable ? peso(auction.minimumNextBid) : "Closed"}</span>
              </div>
              <div className="fx-bid-box">
                <p>Watching</p>
                <span className="inline-flex items-center gap-1.5">
                  <Eye size={17} className="fx-acctext" /> {auction.watchCount || 0}
                </span>
              </div>
              <div className="fx-bid-box">
                <p>Bids</p>
                <span className="inline-flex items-center gap-1.5">
                  <Gavel size={17} className="fx-acctext" /> {auction.bidCount || 0}
                </span>
              </div>
            </div>

            <p
              className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-extrabold tabular-nums ${
                auction.status === "ending_soon"
                  ? "bg-amber-500/90 text-white"
                  : "bg-white/5 text-slate-100"
              }`}
            >
              <Clock3 size={15} /> {timeLabel}
              {biddable ? <span className="font-semibold opacity-80">· ends {formatDateTime(auction.endsAt)}</span> : null}
            </p>
            {auction.reserveMet !== null && biddable ? (
              <p className="mt-2 text-sm text-slate-400">
                {auction.reserveMet ? "Reserve price reached." : "Reserve price not reached yet."}
              </p>
            ) : null}

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={toggleWatch}
                aria-pressed={watched}
                className={`fx-watch-btn flex-1 ${watched ? "is-watching" : ""}`}
              >
                <Heart size={16} fill={watched ? "currentColor" : "none"} />
                {watched ? "Watching" : "Watch this unit"}
              </button>
              <button type="button" onClick={handleShare} className="fx-btn-ghost min-h-11 !px-4 !py-2.5 text-sm">
                <Share2 size={15} /> Share
              </button>
            </div>
            {shareNote ? <p className="mt-2 text-xs font-medium text-emerald-200">{shareNote}</p> : null}
            <p className="mt-2 text-xs leading-5 text-slate-500">
              Watching saves the unit on this device with ending-soon, outbid, and winner alerts.
              Watcher names are never shown.
            </p>

            {biddable ? (
              <form ref={bidFormRef} onSubmit={handleBid} className="mt-6 scroll-mt-24 border-t border-white/10 pt-5">
                <h2 className="font-bold text-white">Place your bid</h2>
                <p className="mt-1 text-sm leading-6 text-slate-400">
                  {auction.requireAccount ? (
                    <>
                      This listing requires a FixHub account.{" "}
                      <Link to="/auth" className="font-semibold underline">Sign in</Link> first, then bid
                      with your verified account.{" "}
                    </>
                  ) : (
                    "No account needed, just your name and contact number. "
                  )}
                  Bidding is a commitment. Winner replies within {auction.winnerReplyHours} hours, then
                  meetup and test before payment.
                </p>
                <div className="mt-4 space-y-3">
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
                    <span className={labelClass}>Quick bid</span>
                    <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Quick bid amounts">
                      {quickChoices.map((choice) => (
                        <button
                          key={choice.label}
                          type="button"
                          aria-pressed={Number(form.amount) === choice.amount}
                          onClick={() => setForm({ ...form, amount: String(choice.amount) })}
                          className={`min-h-11 rounded-2xl border px-1 py-1.5 text-center transition ${
                            Number(form.amount) === choice.amount
                              ? "border-brand-500 bg-brand-500/20 text-white"
                              : "border-white/10 bg-white/5 text-slate-200"
                          }`}
                        >
                          <span className="block whitespace-nowrap text-[11px] font-bold uppercase opacity-75">
                            {choice.label}
                          </span>
                          <span className="block whitespace-nowrap text-[13px] font-extrabold tabular-nums">{peso(choice.amount)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="bid-amount" className={labelClass}>Your bid (₱, or type a custom amount)</label>
                    <input
                      id="bid-amount"
                      ref={amountRef}
                      required
                      type="number"
                      inputMode="numeric"
                      min={auction.minimumNextBid}
                      step={100}
                      value={form.amount}
                      onChange={(event) => setForm({ ...form, amount: event.target.value })}
                      className={`${inputClass} text-lg font-extrabold tabular-nums`}
                    />
                    {Number(form.amount) > 0 && Number(form.amount) < auction.minimumNextBid ? (
                      <p className="mt-1 text-xs font-semibold text-amber-200">
                        Below the minimum. Next bid must be at least {peso(auction.minimumNextBid)}.
                      </p>
                    ) : null}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="bid-name" className={labelClass}>Your name</label>
                      <input
                        id="bid-name"
                        required
                        autoComplete="name"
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
                        autoComplete="tel"
                        value={form.contact}
                        onChange={(event) => setForm({ ...form, contact: event.target.value })}
                        placeholder="09xxxxxxxxx"
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <p className="-mt-1 text-xs text-slate-500">
                    Only FixHub sees your number. It is never shown publicly. Name and number are
                    remembered on this device only, for your next bid.
                  </p>
                  <details className="fx-more rounded-2xl border border-white/10 bg-white/5 px-3.5">
                    <summary className="text-sm text-slate-200">
                      Messenger name (optional)
                      <ChevronDown size={15} className="fx-more-chevron text-slate-400" />
                    </summary>
                    <div className="pb-3.5">
                      <label htmlFor="bid-messenger" className={labelClass}>Messenger / Facebook name</label>
                      <input
                        id="bid-messenger"
                        value={form.messengerName}
                        onChange={(event) => setForm({ ...form, messengerName: event.target.value })}
                        placeholder="Your Facebook name"
                        className={inputClass}
                      />
                    </div>
                  </details>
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
                <button type="submit" disabled={submitting} className="fx-btn-primary mt-4 min-h-12 w-full text-base">
                  {submitting ? <LoaderCircle size={17} className="animate-spin" /> : <Gavel size={17} />}
                  Place bid{Number(form.amount) ? ` · ${peso(Number(form.amount))}` : ""}
                </button>
                <p className="mt-3 text-xs leading-5 text-slate-500">
                  No buy now and no online payment. A bid in the last 2 minutes extends bidding by
                  2 minutes. Bogus bidders are banned.{" "}
                  <Link to="/bidding-rules" className="whitespace-nowrap underline">Full rules</Link>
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
                    <span className="min-w-0 text-slate-300">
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
                    <span className="shrink-0 font-bold tabular-nums text-white">{peso(bid.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-400">No bids yet. Be the first bidder.</p>
            )}
            <p className="mt-3 text-xs text-slate-500">Bidder names are masked. Contact numbers are never shown.</p>
          </div>
        </section>

        <section className="min-w-0 space-y-3" aria-label="Unit details">
          <DetailSection
            title="Condition"
            summary={auction.condition || "Tap to read the unit condition"}
            icon={BadgeCheck}
            defaultOpen
          >
            {auction.condition ? <p className="text-sm leading-6 text-slate-300">{auction.condition}</p> : null}
            {auction.description ? (
              <p className="mt-2 text-sm leading-6 text-slate-300">{auction.description}</p>
            ) : null}
            {!auction.condition && !auction.description ? (
              <p className="text-sm text-slate-400">No condition notes yet. Message FixHub before bidding if unsure.</p>
            ) : null}
            {auction.warrantyNote ? (
              <p className="mt-3 text-sm leading-6 text-slate-300">
                <span className="font-semibold text-white">Warranty:</span> {auction.warrantyNote}
              </p>
            ) : null}
          </DetailSection>

          {auction.honestDefects ? (
            <DetailSection
              title="Honest defects"
              summary={auction.honestDefects}
              icon={CircleAlert}
              tone="text-amber-100"
            >
              <p className="text-sm leading-6 text-slate-300">{auction.honestDefects}</p>
            </DetailSection>
          ) : null}

          {auction.repairedIssue || auction.repairHistory ? (
            <DetailSection
              title="Repair history"
              summary={auction.repairedIssue || "What FixHub replaced or fixed"}
              icon={Wrench}
            >
              {auction.repairedIssue ? (
                <p className="text-sm leading-6 text-slate-300">
                  <span className="font-semibold text-white">Repaired issue:</span> {auction.repairedIssue}
                </p>
              ) : null}
              {auction.repairHistory ? (
                <p className="mt-2 text-sm leading-6 text-slate-300">
                  <span className="font-semibold text-white">What was replaced / done:</span>{" "}
                  {auction.repairHistory}
                </p>
              ) : null}
            </DetailSection>
          ) : null}

          {auction.testResults?.length ? (
            <DetailSection
              title="Test results"
              summary={`${testPass} of ${auction.testResults.length} checks passed`}
              icon={BadgeCheck}
            >
              <ul className="divide-y divide-white/5 text-sm">
                {auction.testResults.map((test, index) => (
                  <li key={index} className="flex justify-between gap-4 py-2">
                    <span className="text-slate-400">{test.label}</span>
                    <span className="inline-flex items-center gap-1 font-medium text-slate-100">
                      <BadgeCheck size={14} className="text-emerald-300" /> {test.result}
                    </span>
                  </li>
                ))}
              </ul>
            </DetailSection>
          ) : null}

          {auction.specs?.length ? (
            <DetailSection
              title="Specs"
              summary={auction.specs.map((spec) => `${spec.label}: ${spec.value}`).join(" · ")}
            >
              <dl className="divide-y divide-white/5 text-sm">
                {auction.specs.map((spec, index) => (
                  <div key={index} className="flex justify-between gap-4 py-2">
                    <dt className="text-slate-400">{spec.label}</dt>
                    <dd className="text-right font-medium text-slate-100">{spec.value}</dd>
                  </div>
                ))}
              </dl>
            </DetailSection>
          ) : null}
        </section>
      </div>

      {/* Sticky action bar (phones): the numbers watchers need, always
          one thumb away, clear of the floating bottom nav. */}
      {createPortal(
      <div className="fx-bid-bar-wrap fixed inset-x-3 bottom-[calc(5.4rem+env(safe-area-inset-bottom,0px))] z-30 mx-auto max-w-xl lg:hidden">
        <div className="fx-bid-bar px-3.5 py-2.5">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                {auction.status === "sold" ? "Sold for" : auction.currentBid ? "Current bid" : "Starting bid"}
              </p>
              <p className="text-xl font-black leading-tight tabular-nums text-white">
                {peso(
                  auction.status === "sold"
                    ? auction.soldPrice || auction.currentBid || 0
                    : auction.currentBid || auction.startingBid
                )}
              </p>
            </div>
            <div className="shrink-0 text-right">
              {biddable ? (
                <p className="text-xs font-bold tabular-nums text-slate-300">
                  Next bid {peso(auction.minimumNextBid)}
                </p>
              ) : null}
              <p
                className={`inline-flex items-center gap-1 text-xs font-extrabold tabular-nums ${
                  auction.status === "ending_soon" ? "text-amber-300" : "text-slate-300"
                }`}
              >
                <Clock3 size={12} /> {timeLabel}
              </p>
              <p className="text-[11px] font-semibold text-slate-400">
                {auction.watchCount || 0} watching · {auction.bidCount || 0} bids
              </p>
            </div>
          </div>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={toggleWatch}
              aria-pressed={watched}
              aria-label={watched ? "Remove from watchlist" : "Watch this unit"}
              className={`fx-watch-btn flex-1 ${watched ? "is-watching" : ""}`}
            >
              <Heart size={16} fill={watched ? "currentColor" : "none"} />
              {watched ? "Watching" : "Watch"}
            </button>
            {biddable ? (
              <button type="button" onClick={scrollToBidForm} className="fx-btn-primary min-h-11 flex-1 !px-4 !py-2.5 text-sm">
                <Gavel size={15} /> Bid now
              </button>
            ) : null}
          </div>
        </div>
      </div>,
      document.body
      )}

      {fullViewIndex !== null && auction.photos?.length
        ? createPortal(
            <FullViewGallery auction={auction} startIndex={fullViewIndex} onClose={() => setFullViewIndex(null)} />,
            document.body
          )
        : null}
    </main>
  );
}
