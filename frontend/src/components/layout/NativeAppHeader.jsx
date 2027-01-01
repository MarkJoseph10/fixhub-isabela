import { ArrowLeft, Bell, MessageSquare, UserRound } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { useChat } from "../../context/ChatContext";
import { useNotifications } from "../../context/NotificationContext";
import { FixHubMark } from "../common/FixHubLogo";

// Phase 2 repair-only native header.
function getRouteMeta(pathname, storeName) {
  if (pathname === "/") return { title: storeName || "FixHub Isabela", subtitle: "Phone, laptop & PC services" };
  if (pathname === "/track-repair") return { title: "Track repair", subtitle: "Check your repair status" };
  if (pathname === "/repairs") return { title: "My repairs", subtitle: "Bookings, quotes, and updates" };
  if (pathname === "/messages" || pathname === "/admin/messages") return { title: "Messages", subtitle: "Repair chats" };
  if (pathname === "/notifications") return { title: "Notifications", subtitle: "Repair updates" };
  if (pathname === "/profile") return { title: "Profile", subtitle: "Your account details" };
  if (pathname === "/contact") return { title: "Contact", subtitle: "Message the shop" };
  if (pathname === "/bidding") return { title: "Bidding", subtitle: "Long-term bidding, no buy now" };
  if (pathname === "/bidding-rules") return { title: "Bidding rules", subtitle: "How bidding works" };
  if (pathname.startsWith("/bidding/")) return { title: "Bidding listing", subtitle: "Place your bid" };
  if (pathname === "/estimate") return { title: "Estimate", subtitle: "Repair price guide" };
  if (pathname === "/queue") return { title: "Walk-in queue", subtitle: "Live queue status" };
  if (pathname === "/download") return { title: "Download app", subtitle: "FixHub Android app" };
  if (pathname === "/privacy-policy") return { title: "Privacy policy", subtitle: "How your data is handled" };
  if (pathname === "/terms") return { title: "Terms", subtitle: "Shop terms" };
  if (pathname === "/admin/technicians") return { title: "Technicians", subtitle: "Create, invite, assign, payout" };
  if (pathname === "/technician") return { title: "My assigned jobs", subtitle: "Jobs Admin assigned to you" };
  if (pathname.startsWith("/technician/")) return { title: "Technician", subtitle: "Assigned jobs only" };
  if (pathname === "/admin") return { title: "Admin home", subtitle: "What needs doing" };
  if (pathname === "/admin/repairs/completed") return { title: "Completed archive", subtitle: "Finished jobs, read-only" };
  if (pathname === "/admin/repairs/cancelled") return { title: "Cancelled archive", subtitle: "Cancelled jobs, read-only" };
  if (pathname.startsWith("/admin/repairs/")) return { title: "Repair job", subtitle: "One page per job task" };
  if (pathname.startsWith("/admin/repairs")) return { title: "Pending bookings", subtitle: "Tap Open. One step at a time." };
  if (pathname === "/repairs/completed") return { title: "Completed archive", subtitle: "Your finished repairs" };
  if (pathname === "/repairs/cancelled") return { title: "Cancelled archive", subtitle: "Your cancelled repairs" };
  if (pathname.startsWith("/admin/bidding")) return { title: "Bidding admin", subtitle: "Listings, bids, winner" };
  if (pathname.startsWith("/admin/settings")) return { title: "Settings", subtitle: "Shop, payment, warranty, app" };
  if (pathname.startsWith("/admin")) return { title: "Admin", subtitle: "Repair shop" };
  if (pathname.startsWith("/auth")) return { title: "Account", subtitle: "Log in or create an account" };
  return { title: storeName || "FixHub Isabela", subtitle: "Repair shop" };
}

const TAB_ROOTS = new Set(["/", "/track-repair", "/repairs", "/bidding", "/admin/repairs", "/admin/bidding", "/admin/messages", "/admin", "/profile", "/auth", "/notifications"]);

export default function NativeAppHeader() {
  const { user, isAdmin, isTechnician } = useAuth();
  const { settings } = useStoreSettings();
  const { unreadChatCount } = useChat();
  const { unreadCount } = useNotifications();
  const location = useLocation();
  const navigate = useNavigate();
  const meta = getRouteMeta(location.pathname, settings.storeName);
  const showBack = !TAB_ROOTS.has(location.pathname);
  const messagesRoute = isAdmin ? "/admin/messages" : isTechnician ? "/technician/messages" : "/messages";

  return (
    <header className="fx-topbar">
      <div className="flex items-center gap-2 px-3 py-2">
        {showBack ? (
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Go back"
            className="fx-btn-ghost inline-flex min-h-[44px] shrink-0 !px-3 !py-2 text-sm"
          >
            <ArrowLeft size={16} /> Back
          </button>
        ) : null}
        {!showBack ? <FixHubMark size={34} /> : null}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{meta.title}</p>
          <p className="fx-dim truncate text-xs">{meta.subtitle}</p>
        </div>
        {user ? (
          <>
            <Link
              to={messagesRoute}
              aria-label={unreadChatCount ? `Messages, ${unreadChatCount} unread` : "Messages"}
              className="fx-btn-ghost relative inline-flex min-h-[44px] shrink-0 !px-3 !py-2 text-sm"
            >
              <MessageSquare size={16} /> Messages
              {unreadChatCount ? <span className="fx-icon-badge">{unreadChatCount > 9 ? "9+" : unreadChatCount}</span> : null}
            </Link>
            <Link
              to="/notifications"
              aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
              className="fx-btn-ghost relative inline-flex min-h-[44px] shrink-0 !px-3 !py-2 text-sm"
            >
              <Bell size={16} /> Alerts
              {unreadCount ? <span className="fx-icon-badge">{unreadCount > 9 ? "9+" : unreadCount}</span> : null}
            </Link>
            <Link
              to={isTechnician ? "/technician/profile" : "/profile"}
              aria-label={`Profile, ${user.name || "your account"}${isAdmin ? ", admin" : isTechnician ? ", technician" : ""}`}
              className="fx-btn-ghost inline-flex min-h-[44px] shrink-0 !px-3 !py-2 text-sm"
            >
              <UserRound size={15} /> Profile
            </Link>
          </>
        ) : (
          <Link to="/auth" className="fx-btn-primary inline-flex min-h-[44px] shrink-0 !px-4 !py-2 text-sm">
            Log in
          </Link>
        )}
      </div>
    </header>
  );
}
