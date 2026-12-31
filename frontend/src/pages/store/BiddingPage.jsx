import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BellRing, ChevronDown, Gavel, Heart, LoaderCircle, Search, Trophy } from "lucide-react";
import api from "../../api/client";
import AuctionCard from "../../components/auction/AuctionCard";
import { apiErrorMessage } from "../../utils/apiError";
import {
  AUCTION_CATEGORIES,
  loadDeviceToken,
  loadMyBids,
  loadWatchlist,
  saveWatchlist,
  serverOffsetMs,
  sortWatchlist,
  watchlistAlerts
} from "../../utils/auctions";

// Public bidding list. Long-term bidding: each listing shows its own end
// date set by FixHub. No buy now; guest bidding by default, a listing
// may require an account.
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

  // Optimistic device watchlist + real backend watcher row. The server
  // returns the true count, which replaces the card number.
  const toggleWatch = useCallback((auction) => {
    const id = String(auction._id);
    const watching = !loadWatchlist().includes(id);
    setWatchlist((current) => {
      const next = watching ? [...current, id] : current.filter((entry) => entry !== id);
      saveWatchlist(next);
      return next;
    });
    setAuctions((current) =>
      current.map((entry) =>
        String(entry._id) === id
          ? { ...entry, watchCount: Math.max(0, (entry.watchCount || 0) + (watching ? 1 : -1)) }
          : entry
      )
    );
    api
      .post(`/auctions/${id}/watch`, { watching, deviceToken: loadDeviceToken() })
      .then(({ data }) => {
        if (typeof data.watchCount === "number") {
          setAuctions((current) =>
            current.map((entry) =>
              String(entry._id) === id ? { ...entry, watchCount: data.watchCount } : entry
            )
          );
        }
      })
      .catch(() => {});
  }, []);

  // Register this device's saved watchlist with the backend once, so
  // watchers saved before real watcher rows existed are counted.
  useEffect(() => {
    const saved = loadWatchlist();
    if (!saved.length) return;
    const token = loadDeviceToken();
    saved.forEach((id) => {
      api.post(`/auctions/${id}/watch`, { watching: true, deviceToken: token }).catch(() => {});
    });
  }, []);

  const visible = useMemo(() => {
    const filtered = auctions.filter((auction) => {
      if (category !== "all" && auction.category !== category) return false;
      if (search && !`${auction.title} ${auction.brand} ${auction.model}`.toLowerCase().includes(search.toLowerCase())) {
        return false;
      }
      if (tab === "sold") return auction.status === "sold" || auction.status === "ended";
      if (tab === "watchlist") return watchlist.includes(String(auction._id));
      return ["live", "ending_soon", "upcoming"].includes(auction.status);
    });
    return tab === "watchlist" ? sortWatchlist(filtered) : filtered;
  }, [auctions, category, search, tab, watchlist]);

  const alerts = useMemo(
    () =>
      watchlistAlerts(
        auctions.filter((auction) => watchlist.includes(String(auction._id))),
        loadMyBids()
      ),
    [auctions, watchlist]
  );
  const alertByAuction = useMemo(() => {
    const map = {};
    for (const alert of alerts) {
      if (!map[alert.auctionId]) map[alert.auctionId] = alert.kind;
    }
    return map;
  }, [alerts]);

  const endingSoon = useMemo(
    () =>
      auctions
        .filter((auction) => auction.status === "ending_soon")
        .sort((a, b) => new Date(a.endsAt) - new Date(b.endsAt))
        .slice(0, 4),
    [auctions]
  );

  return (
    <main className="page-shell py-4 sm:py-8">
      <h1 className="text-2xl font-bold text-white sm:text-3xl">Bid on tested units</h1>
      <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-400 sm:text-sm sm:leading-6">
        Guest bidding on most listings. Meetup in Aurora, Isabela, test before payment.{" "}
        <Link to="/bidding-rules" className="fx-acctext font-semibold underline">
          Bidding rules
        </Link>
      </p>
      <details className="fx-accordion mt-3 max-w-2xl rounded-xl border border-white/10 bg-white/5">
        <summary className="flex min-h-11 items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-200 sm:text-sm">
          <span className="flex-1">How bidding works</span>
          <ChevronDown size={16} className="fx-acc-chevron text-slate-400" />
        </summary>
        <p className="border-t border-white/10 px-3 py-2.5 text-xs leading-5 text-slate-300 sm:text-sm sm:leading-6">
          Phones, laptops, computers, PC parts, and repaired units from FixHub. Bidding runs for
          days, not minutes. Each listing shows its own end date. Starting bid is at least ₱1,000
          and every next bid is at least ₱100 higher. No buy now, and most listings need no account to bid.
        </p>
      </details>

      {endingSoon.length && tab === "live" ? (
        <section className="mt-5" aria-label="Ending soon">
          <h2 className="text-lg font-bold text-white sm:text-xl">Ending soon</h2>
          <div className="fx-scroll-row mt-3 sm:grid-cols-2 lg:grid-cols-4">
            {endingSoon.map((auction) => (
              <AuctionCard
                key={auction._id}
                auction={auction}
                offsetMs={offsetMs}
                watched={watchlist.includes(String(auction._id))}
                onToggleWatch={toggleWatch}
                alertKind={alertByAuction[String(auction._id)] || ""}
              />
            ))}
          </div>
        </section>
      ) : null}

      <div className="fx-chip-row mt-5 items-center" role="tablist" aria-label="Bidding sections">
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

      {alerts.length ? (
        <section className="mt-4 space-y-2" aria-label="Watchlist alerts">
          {alerts.slice(0, 3).map((alert) => (
            <Link
              key={`${alert.auctionId}-${alert.kind}`}
              to={`/bidding/${alert.auctionId}`}
              className={`flex items-start gap-3 rounded-2xl border px-4 py-3 ${
                alert.kind === "winner"
                  ? "border-emerald-400/40 bg-emerald-400/10"
                  : alert.kind === "outbid"
                    ? "border-rose-400/40 bg-rose-400/10"
                    : "border-amber-400/40 bg-amber-400/10"
              }`}
            >
              {alert.kind === "winner" ? (
                <Trophy size={18} className="mt-0.5 shrink-0 text-emerald-200" />
              ) : (
                <BellRing size={18} className="mt-0.5 shrink-0 text-amber-100" />
              )}
              <span className="min-w-0">
                <span className="block text-sm font-bold text-white">{alert.title}</span>
                <span className="block text-sm leading-5 text-slate-300">{alert.message}</span>
              </span>
            </Link>
          ))}
        </section>
      ) : null}

      <div className="fx-chip-row mt-2.5 items-center">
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
        <label className="relative ml-auto min-w-[170px] flex-1 sm:w-64 sm:flex-none">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search model..."
            className="w-full rounded-full border border-white/10 bg-slate-950/40 py-2 pl-9 pr-4 text-sm text-white outline-none transition focus:border-brand-500/60"
          />
        </label>
      </div>

      {loading ? (
        <p className="mt-8 inline-flex items-center gap-2 text-sm text-slate-300">
          <LoaderCircle size={16} className="animate-spin" /> Loading bidding listings...
        </p>
      ) : error ? (
        <div className="fx-card mt-5 rounded-[18px] p-5 text-center">
          <p className="text-sm text-slate-300">{error}</p>
          <button type="button" onClick={load} className="fx-btn-primary mt-4 !px-5 !py-2.5 text-sm">
            Retry
          </button>
        </div>
      ) : visible.length ? (
        <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {visible.map((auction) => (
            <AuctionCard
              key={auction._id}
              auction={auction}
              offsetMs={offsetMs}
              watched={watchlist.includes(String(auction._id))}
              onToggleWatch={toggleWatch}
              alertKind={alertByAuction[String(auction._id)] || ""}
            />
          ))}
        </div>
      ) : (
        <div className="fx-card mt-5 rounded-[18px] p-6 text-center">
          <Gavel size={28} className="mx-auto text-slate-500" />
          <p className="mt-3 font-semibold text-white">
            {tab === "sold"
              ? "No sold listings yet"
              : tab === "watchlist"
                ? "Your watchlist is empty"
                : "No live bidding listings right now"}
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-400">
            {tab === "watchlist"
              ? "Tap Watch on a listing to save it here. You will see ending-soon, outbid, and winner alerts on this device, no account needed."
              : "New units are listed after they are repaired and tested. Check back soon, or message FixHub Isabela on Facebook."}
          </p>
          {tab === "watchlist" ? (
            <button type="button" onClick={() => setTab("live")} className="fx-btn-primary mt-4 !px-5 !py-2.5 text-sm">
              <Gavel size={15} /> See live listings
            </button>
          ) : null}
        </div>
      )}
    </main>
  );
}
