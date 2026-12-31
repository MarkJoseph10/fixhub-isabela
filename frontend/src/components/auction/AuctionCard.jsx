import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Clock3, Eye, Gavel, Heart, MapPin, ShieldCheck, Share2 } from "lucide-react";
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
      ? "border-amber-400/40 bg-amber-400/10 text-amber-100"
      : status === "live"
        ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-100"
        : status === "sold"
          ? "border-brand-500/40 bg-brand-500/15 text-brand-50"
          : "border-white/15 bg-white/5 text-slate-300";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${tone}`}>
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

export default function AuctionCard({ auction, offsetMs = 0, watched = false, onToggleWatch }) {
  const now = useNowTick();
  const [shareNote, setShareNote] = useState("");
  const photo = auction.photos?.[0];
  const ended = auction.status === "ended" || auction.status === "sold";

  async function handleShare(event) {
    event.preventDefault();
    const result = await shareAuction(auction);
    setShareNote(result === "copied" ? "Link copied" : result === "shared" ? "Shared" : "");
    if (result === "copied" || result === "shared") {
      window.setTimeout(() => setShareNote(""), 2500);
    }
  }

  return (
    <article className="fx-card flex h-full flex-col overflow-hidden rounded-[18px] transition hover:-translate-y-0.5">
      <Link to={`/bidding/${auction._id}`} className="block">
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900/60">
          {photo?.url ? (
            <img
              src={resolveMediaUrl(photo.url)}
              alt={photo.alt || auction.title}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-500">
              <Gavel size={40} />
            </div>
          )}
          <div className="absolute left-2 top-2 flex gap-1.5">
            <StatusPill status={auction.status} />
            <span className="inline-flex items-center rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
              {CATEGORY_LABELS[auction.category] || auction.category}
            </span>
            {auction.requireAccount ? (
              <span className="inline-flex items-center rounded-full border border-sky-300/40 bg-black/50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-sky-100">
                Account required
              </span>
            ) : null}
          </div>
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <Link to={`/bidding/${auction._id}`} className="line-clamp-2 text-sm font-bold leading-snug text-white hover:underline sm:text-base">
          {auction.title}
        </Link>
        {auction.condition ? <p className="line-clamp-1 text-xs text-slate-400 sm:text-sm">{auction.condition}</p> : null}
        {auction.repairedIssue ? (
          <p className="line-clamp-1 text-xs text-slate-400 sm:text-sm">
            <span className="font-semibold text-slate-200">Repaired:</span> {auction.repairedIssue}
          </p>
        ) : null}
        <div className="mt-auto space-y-1 pt-1.5">
          {auction.status === "sold" ? (
            <p className="text-base font-extrabold text-white sm:text-lg">
              Sold for {peso(auction.soldPrice || auction.currentBid || 0)}
            </p>
          ) : (
            <>
              <p className="text-base font-extrabold text-white sm:text-lg">
                {auction.currentBid ? peso(auction.currentBid) : peso(auction.startingBid)}
                <span className="ml-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  {auction.currentBid ? "current bid" : "starting bid"}
                </span>
              </p>
              <p className="text-xs text-slate-400 sm:text-sm">
                {auction.bidCount} bid{auction.bidCount === 1 ? "" : "s"}
                {!ended ? ` · next bid at least ${peso(auction.minimumNextBid)}` : ""}
              </p>
            </>
          )}
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 sm:text-sm">
            <Clock3 size={14} className="fx-acctext" />
            {ended
              ? `Ended ${formatDateTime(auction.endsAt)}`
              : auction.status === "upcoming"
                ? `Starts ${formatDateTime(auction.startsAt)}`
                : formatCountdown(auction.endsAt, offsetMs, now)}
          </p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1"><MapPin size={12} /> Aurora, Isabela pickup</span>
            <span className="inline-flex items-center gap-1"><Eye size={12} /> {auction.watchCount || 0} watching</span>
          </p>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <Link to={`/bidding/${auction._id}`} className="fx-btn-primary min-h-10 flex-1 !px-3 !py-2 text-sm">
            <Gavel size={15} /> {ended ? "View listing" : "Place a bid"}
          </Link>
          {onToggleWatch ? (
            <button
              type="button"
              onClick={() => onToggleWatch(auction)}
              aria-pressed={watched}
              aria-label={watched ? "Remove from watchlist" : "Watch this listing"}
              className="fx-icon-btn"
              title={watched ? "Watching (saved on this device)" : "Watch (saved on this device)"}
            >
              <Heart size={17} fill={watched ? "currentColor" : "none"} />
            </button>
          ) : null}
          <button type="button" onClick={handleShare} aria-label="Share listing" className="fx-icon-btn" title="Share link">
            <Share2 size={17} />
          </button>
        </div>
        {shareNote ? <p className="text-xs font-medium text-emerald-200">{shareNote}</p> : null}
      </div>
    </article>
  );
}
