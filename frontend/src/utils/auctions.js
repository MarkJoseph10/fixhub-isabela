// Bidding helpers (Dec 30, 2026). English UI. Countdowns are computed
// from server time: pages store the offset between serverNow and the
// device clock, so a wrong phone clock cannot fake the end time.
import { peso } from "./commerce";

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
