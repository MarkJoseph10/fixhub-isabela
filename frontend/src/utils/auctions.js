// Bidding helpers (Dec 30, 2026). English UI. Countdowns are computed
// from server time: pages store the offset between serverNow and the
// device clock, so a wrong phone clock cannot fake the end time.
import { peso } from "./commerce.js";

export { peso };

export const AUCTION_CATEGORIES = [
  { key: "all", label: "All" },
  { key: "phone", label: "Phones" },
  { key: "laptop", label: "Laptops" },
  { key: "computer", label: "Computers" },
  { key: "pc_parts", label: "PC parts" },
  { key: "repaired_unit", label: "Repaired units" }
];

export const CATEGORY_LABELS = {
  phone: "Phone",
  laptop: "Laptop",
  computer: "Computer",
  pc_parts: "PC parts",
  repaired_unit: "Repaired unit"
};

export const STATUS_LABELS = {
  live: "Live",
  ending_soon: "Ending soon",
  upcoming: "Starts soon",
  ended: "Ended",
  sold: "Sold",
  draft: "Draft",
  cancelled: "Cancelled"
};

export function serverOffsetMs(serverNow) {
  if (!serverNow) return 0;
  const server = new Date(serverNow).getTime();
  return Number.isNaN(server) ? 0 : server - Date.now();
}

export function formatCountdown(endsAt, offsetMs = 0, nowMs = Date.now()) {
  if (!endsAt) return "";
  const diff = new Date(endsAt).getTime() - (nowMs + offsetMs);
  if (diff <= 0) return "Ended";
  const totalSeconds = Math.floor(diff / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m left`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s left`;
  if (minutes > 0) return `${minutes}m ${seconds}s left`;
  return `${seconds}s left`;
}

export function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

// Watchlist is saved on this device only (no account in v1).
const WATCH_KEY = "fixhub-bidding-watchlist";

export function loadWatchlist() {
  try {
    const raw = window.localStorage.getItem(WATCH_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function saveWatchlist(ids) {
  try {
    window.localStorage.setItem(WATCH_KEY, JSON.stringify([...new Set(ids.map(String))]));
  } catch {
    // Storage unavailable (private mode): watchlist just will not persist.
  }
}

export function auctionShareUrl(id) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const hashRoute =
    typeof window !== "undefined" && window.location.hash.startsWith("#/");
  return hashRoute ? `${origin}/#/bidding/${id}` : `${origin}/bidding/${id}`;
}

export async function shareAuction(auction) {
  const url = auctionShareUrl(auction._id);
  const text = `Bidding: ${auction.title} at FixHub Isabela. Current bid ${
    auction.currentBid ? peso(auction.currentBid) : "none yet"
  }. No account needed to bid.`;
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title: auction.title, text, url });
      return "shared";
    } catch {
      return "cancelled";
    }
  }
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    await navigator.clipboard.writeText(`${text} ${url}`);
    return "copied";
  }
  return url;
}

// --- Watcher identity + device alerts (Jan 1, 2027) -----------------------
// The device token is a random id kept on this phone/browser only. The
// server hashes it before storage and only ever returns a watcher
// count, so watchers stay anonymous. The device watchlist above is
// preserved as-is; this token just makes the backend count real
// (watching twice = one watcher) and lets alerts work for guests.
const DEVICE_KEY = "fixhub-bidding-device";
const MY_BIDS_KEY = "fixhub-bidding-my-bids";
const GUEST_KEY = "fixhub-bidding-guest";

export function loadDeviceToken() {
  try {
    let token = window.localStorage.getItem(DEVICE_KEY) || "";
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(token)) {
      token =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID().replace(/-/g, "")
          : `dev${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
      window.localStorage.setItem(DEVICE_KEY, token);
    }
    return token;
  } catch {
    return "";
  }
}

function loadJson(key, fallback) {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) || "null");
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

// Bids placed from this device: { [auctionId]: amount }. Amount only,
// no contact - enough to show "outbid" / "you may have won" alerts.
export function loadMyBids() {
  const parsed = loadJson(MY_BIDS_KEY, {});
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
}

export function saveMyBid(auctionId, amount) {
  try {
    const bids = loadMyBids();
    bids[String(auctionId)] = Number(amount) || 0;
    window.localStorage.setItem(MY_BIDS_KEY, JSON.stringify(bids));
  } catch {
    // Alerts just will not persist on this device.
  }
}

// Guest name/contact remembered on this device so the next bid only
// needs the amount. Never sent anywhere except the bid itself.
export function loadGuestIdentity() {
  const parsed = loadJson(GUEST_KEY, {});
  return {
    name: typeof parsed?.name === "string" ? parsed.name : "",
    contact: typeof parsed?.contact === "string" ? parsed.contact : ""
  };
}

export function saveGuestIdentity(name, contact) {
  try {
    window.localStorage.setItem(GUEST_KEY, JSON.stringify({ name, contact }));
  } catch {
    // Ignore: the form still works, it just will not prefill.
  }
}

// Watchlist order: ending soonest first, then upcoming, finished last.
export function sortWatchlist(auctions) {
  const rank = { ending_soon: 0, live: 1, upcoming: 2, ended: 3, sold: 4 };
  return [...auctions].sort((a, b) => {
    const byRank = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
    if (byRank) return byRank;
    return new Date(a.endsAt || 0) - new Date(b.endsAt || 0);
  });
}

// In-app alerts for watched listings on this device. Works for guests
// (no account, no push permission); signed-in users also get server
// notifications for the same events.
export function watchlistAlerts(auctions, myBids = {}) {
  const alerts = [];
  for (const auction of auctions) {
    const mine = Number(myBids[String(auction._id)] || 0);
    const current = Number(auction.currentBid || 0);
    if (mine && current > mine && ["live", "ending_soon"].includes(auction.status)) {
      alerts.push({
        auctionId: String(auction._id),
        kind: "outbid",
        title: "You were outbid",
        message: `${auction.title} is now at ${peso(current)}. Your bid was ${peso(mine)}.`
      });
    } else if (mine && current === mine && ["ended", "sold"].includes(auction.status)) {
      alerts.push({
        auctionId: String(auction._id),
        kind: "winner",
        title: "You may have won",
        message: `${auction.title} ended with your ${peso(mine)} bid on top. FixHub will message your contact number for the meetup.`
      });
    }
    if (auction.status === "ending_soon") {
      alerts.push({
        auctionId: String(auction._id),
        kind: "ending_soon",
        title: "Ending soon",
        message: `${auction.title} ends within 24 hours at ${current ? peso(current) : "no bids yet"}.`
      });
    }
  }
  const rank = { outbid: 0, winner: 1, ending_soon: 2 };
  return alerts.sort((a, b) => rank[a.kind] - rank[b.kind]);
}
