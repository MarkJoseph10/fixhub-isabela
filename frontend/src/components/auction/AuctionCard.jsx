import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Clock3, Eye, Gavel, Heart, Images, MapPin, ShieldCheck, Share2 } from "lucide-react";
import { resolveMediaUrl } from "../../utils/media";
import {
  CATEGORY_LABELS,
  STATUS_LABELS,
  formatCountdown,
  formatDateTime,
  peso,
  shareAuction
} from "../../utils/auctions";

export function useNowTick(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

export function StatusPill({ status }) {
  const tone =
    status === "ending_soon"
      ? "border-amber-300/60 bg-amber-500/85 text-white"
      : status === "live"
        ? "border-emerald-300/60 bg-emerald-600/85 text-white"
        : status === "sold"
          ? "border-brand-300/60 bg-brand-600/85 text-white"
          : "border-white/25 bg-black/60 text-slate-100";
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide shadow ${tone}`}>
      {status === "live" || status === "ending_soon" ? (
        <span className="fx-live-dot" aria-hidden />
      ) : null}
      {STATUS_LABELS[status] || status}
    </span>
  );
}

export function TrustBadges({ badges }) {
  const list = badges?.length
    ? badges
    : ["Tested by FixHub", "Real photos of the actual unit", "Meetup and test before payment", "Aurora, Isabela pickup"];
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Trust badges">
      {list.map((badge) => (
        <li
          key={badge}
          className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200"
        >
          <ShieldCheck size={12} className="fx-acctext" /> {badge}
        </li>
      ))}
    </ul>
  );
}

// Watcher-first phone card (Jan 1, 2027): big unit photo, status and
// countdown on the photo, current bid + next minimum bid side by side,
// watcher/bid counts, and a labeled Watch button (not icon-only).
export default function AuctionCard({ auction, offsetMs = 0, watched = false, onToggleWatch, alertKind = "" }) {
  const now = useNowTick();
  const [shareNote, setShareNote] = useState("");
  const photo = auction.photos?.[0];
  const photoCount = auction.photos?.length || 0;
  const ended = auction.status === "ended" || auction.status === "sold";
  const urgent = auction.status === "ending_soon";

  async function handleShare(event) {
    event.preventDefault();
    const result = await shareAuction(auction);
    setShareNote(result === "copied" ? "Link copied" : result === "shared" ? "Shared" : "");
    if (result === "copied" || result === "shared") {
      window.setTimeout(() => setShareNote(""), 2500);
    }
  }

  const timeLabel = ended
    ? `Ended ${formatDateTime(auction.endsAt)}`
    : auction.status === "upcoming"
      ? `Starts ${formatDateTime(auction.startsAt)}`
      : formatCountdown(auction.endsAt, offsetMs, now);

  return (
    <article className="fx-card flex h-full flex-col overflow-hidden rounded-[20px] transition hover:-translate-y-0.5">
      <Link to={`/bidding/${auction._id}`} className="block" aria-label={`View ${auction.title}`}>
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900/60 sm:aspect-[16/10]">
          {photo?.url ? (
            <img
              src={resolveMediaUrl(photo.url)}
              alt={photo.alt || auction.title}
              className="h-full w-full object-cover"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-500">
              <Gavel size={44} />
              <span className="text-xs font-semibold">Photos coming soon</span>
            </div>
          )}
          <div className="absolute inset-x-0 top-0 flex flex-wrap items-start gap-1.5 bg-gradient-to-b from-black/55 to-transparent p-2.5 pb-6">
            <StatusPill status={auction.status} />
            <span className="inline-flex items-center rounded-full border border-white/25 bg-black/55 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
              {CATEGORY_LABELS[auction.category] || auction.category}
            </span>
            {auction.requireAccount ? (
              <span className="inline-flex items-center rounded-full border border-sky-300/50 bg-black/55 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-sky-100">
                Account required
              </span>
            ) : null}
            {alertKind && alertKind !== "ending_soon" ? (
              <span className="inline-flex items-center rounded-full border border-rose-300/60 bg-rose-600/90 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white">
                {alertKind === "outbid" ? "Outbid" : alertKind === "winner" ? "You may have won" : "Ending soon"}
              </span>
            ) : null}
          </div>
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent p-2.5 pt-8">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-extrabold tabular-nums text-white shadow ${
                urgent ? "bg-amber-500/90" : "bg-black/60"
              }`}
            >
              <Clock3 size={13} /> {timeLabel}
            </span>
            {photoCount > 1 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-[11px] font-bold text-white">
                <Images size={12} /> {photoCount}
              </span>
            ) : null}
          </div>
        </div>
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-3.5">
        <Link
          to={`/bidding/${auction._id}`}
          className="line-clamp-2 text-base font-bold leading-snug text-white hover:underline"
        >
          {auction.title}
        </Link>
        {auction.condition ? (
          <p className="line-clamp-1 text-sm text-slate-400">{auction.condition}</p>
        ) : null}
        {auction.repairedIssue ? (
          <p className="line-clamp-1 text-sm text-slate-400">
            <span className="font-semibold text-slate-200">Repaired:</span> {auction.repairedIssue}
          </p>
        ) : null}

        <div className="mt-auto grid grid-cols-2 gap-2 pt-1">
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
            <p>{ended ? "Bidding" : "Next bid at least"}</p>
            <span>{ended ? "Closed" : peso(auction.minimumNextBid)}</span>
          </div>
        </div>

        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-semibold text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <Eye size={15} className="fx-acctext" /> {auction.watchCount || 0} watching
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Gavel size={15} className="fx-acctext" /> {auction.bidCount || 0} bid
            {auction.bidCount === 1 ? "" : "s"}
          </span>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
            <MapPin size={12} /> Aurora, Isabela
          </span>
        </p>

        <div className="flex items-stretch gap-2">
          <Link to={`/bidding/${auction._id}`} className="fx-btn-primary min-h-11 flex-1 whitespace-nowrap !px-3 !py-2.5 text-sm">
            <Gavel size={16} /> {ended ? "View listing" : "Place a bid"}
          </Link>
          {onToggleWatch ? (
            <button
              type="button"
              onClick={() => onToggleWatch(auction)}
              aria-pressed={watched}
              aria-label={watched ? `Remove ${auction.title} from watchlist` : `Watch ${auction.title}`}
              className={`fx-watch-btn${watched ? " is-watching" : ""}`}
              title={watched ? "Watching - tap to remove" : "Watch this listing"}
            >
              <Heart size={16} fill={watched ? "currentColor" : "none"} />
              {watched ? "Watching" : "Watch"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share listing"
            className="fx-icon-btn !h-auto min-h-11 !w-11 shrink-0"
            title="Share link"
          >
            <Share2 size={17} />
          </button>
        </div>
        {shareNote ? <p className="text-xs font-medium text-emerald-200">{shareNote}</p> : null}
      </div>
    </article>
  );
}
