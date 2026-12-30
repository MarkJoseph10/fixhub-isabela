import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Gavel, Heart, LoaderCircle, Search } from "lucide-react";
import api from "../../api/client";
import AuctionCard from "../../components/auction/AuctionCard";
import { apiErrorMessage } from "../../utils/apiError";
import {
  AUCTION_CATEGORIES,
  loadWatchlist,
  saveWatchlist,
  serverOffsetMs
} from "../../utils/auctions";

// Public bidding list. Long-term bidding: each listing shows its own end
// date set by FixHub. No buy now, no account needed to bid.
export default function BiddingPage() {
  const [auctions, setAuctions] = useState([]);
  const [offsetMs, setOffsetMs] = useState(0);
  const [category, setCategory] = useState("all");
  const [tab, setTab] = useState("live"); // live | watchlist | sold
  const [search, setSearch] = useState("");
  const [watchlist, setWatchlist] = useState(() => loadWatchlist());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const { data } = await api.get("/auctions");
      setAuctions(Array.isArray(data.auctions) ? data.auctions : []);
      setOffsetMs(serverOffsetMs(data.serverNow));
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load bidding listings."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30000);
    return () => window.clearInterval(timer);
  }, [load]);

  const toggleWatch = useCallback((auction) => {
    setWatchlist((current) => {
      const watching = current.includes(String(auction._id));
      const next = watching
        ? current.filter((id) => id !== String(auction._id))
        : [...current, String(auction._id)];
      saveWatchlist(next);
      api.post(`/auctions/${auction._id}/watch`, { watching: !watching }).catch(() => {});
      return next;
    });
  }, []);

  const visible = useMemo(() => {
    return auctions.filter((auction) => {
      if (category !== "all" && auction.category !== category) return false;
      if (search && !`${auction.title} ${auction.brand} ${auction.model}`.toLowerCase().includes(search.toLowerCase())) {
        return false;
      }
      if (tab === "sold") return auction.status === "sold" || auction.status === "ended";
      if (tab === "watchlist") return watchlist.includes(String(auction._id));
      return ["live", "ending_soon", "upcoming"].includes(auction.status);
    });
  }, [auctions, category, search, tab, watchlist]);

  const endingSoon = useMemo(
    () =>
      auctions
        .filter((auction) => auction.status === "ending_soon")
        .sort((a, b) => new Date(a.endsAt) - new Date(b.endsAt))
        .slice(0, 4),
    [auctions]
  );

  return (
    <main className="page-shell py-8 sm:py-12">
      <p className="fx-eyebrow">FixHub Isabela bidding</p>
      <h1 className="mt-2 text-3xl font-bold text-white sm:text-4xl">Bid on tested units</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
        Phones, laptops, computers, PC parts, and repaired units from FixHub. Bidding runs for
        days, not minutes. Each listing shows its own end date. Starting bid is at least ₱1,000
        and every next bid is at least ₱100 higher. No buy now, and no account needed to bid.
        Meetup in Aurora, Isabela and test the unit before payment.{" "}
        <Link to="/bidding-rules" className="fx-acctext font-semibold underline">
          Read the bidding rules
        </Link>
      </p>

      {endingSoon.length && tab === "live" ? (
        <section className="mt-8" aria-label="Ending soon">
          <h2 className="text-xl font-bold text-white">Ending soon</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {endingSoon.map((auction) => (
              <AuctionCard
                key={auction._id}
                auction={auction}
                offsetMs={offsetMs}
                watched={watchlist.includes(String(auction._id))}
                onToggleWatch={toggleWatch}
              />
            ))}
          </div>
        </section>
      ) : null}

      <div className="mt-8 flex flex-wrap items-center gap-2" role="tablist" aria-label="Bidding sections">
        {[
          { key: "live", label: "Live listings" },
          { key: "watchlist", label: `Watchlist (${watchlist.length})` },
          { key: "sold", label: "Sold archive" }
        ].map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`fx-chip-btn${tab === key ? " !border-brand-500/60 !bg-brand-500/15 font-bold" : ""}`}
          >
            {key === "watchlist" ? <Heart size={13} /> : <Gavel size={13} />} {label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {AUCTION_CATEGORIES.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setCategory(key)}
            aria-pressed={category === key}
            className={`fx-chip-btn${category === key ? " !border-brand-500/60 !bg-brand-500/15 font-bold" : ""}`}
          >
            {label}
          </button>
        ))}
        <label className="relative ml-auto w-full sm:w-64">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search model..."
            className="w-full rounded-full border border-white/10 bg-slate-950/40 py-2.5 pl-9 pr-4 text-sm text-white outline-none transition focus:border-brand-500/60"
          />
        </label>
      </div>

      {loading ? (
        <p className="mt-12 inline-flex items-center gap-2 text-sm text-slate-300">
          <LoaderCircle size={16} className="animate-spin" /> Loading bidding listings...
        </p>
      ) : error ? (
        <div className="fx-card mt-8 rounded-[24px] p-6 text-center">
          <p className="text-sm text-slate-300">{error}</p>
          <button type="button" onClick={load} className="fx-btn-primary mt-4 !px-5 !py-2.5 text-sm">
            Retry
          </button>
        </div>
      ) : visible.length ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((auction) => (
            <AuctionCard
              key={auction._id}
              auction={auction}
              offsetMs={offsetMs}
              watched={watchlist.includes(String(auction._id))}
              onToggleWatch={toggleWatch}
            />
          ))}
        </div>
      ) : (
        <div className="fx-card mt-8 rounded-[24px] p-8 text-center">
          <Gavel size={32} className="mx-auto text-slate-500" />
          <p className="mt-3 font-semibold text-white">
            {tab === "sold"
              ? "No sold listings yet"
              : tab === "watchlist"
                ? "Your watchlist is empty"
                : "No live bidding listings right now"}
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-400">
            {tab === "watchlist"
              ? "Tap the heart on a listing to save it on this device and see it here."
              : "New units are listed after they are repaired and tested. Check back soon, or message FixHub Isabela on Facebook."}
          </p>
        </div>
      )}
    </main>
  );
}
