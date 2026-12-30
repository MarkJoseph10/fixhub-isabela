import { ArrowLeft, Bell, MessageSquare } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useStoreSettings } from "../../context/StoreSettingsContext";

// Phase 2 repair-only native header.
function getRouteMeta(pathname, storeName) {
  if (pathname === "/") return { title: storeName || "FixHub Isabela", subtitle: "Cellphone & laptop repair" };
  if (pathname === "/track-repair") return { title: "Track repair", subtitle: "Check your repair status" };
  if (pathname === "/repairs") return { title: "My repairs", subtitle: "Bookings, quotes, and updates" };
  if (pathname === "/messages" || pathname === "/admin/messages") return { title: "Messages", subtitle: "Repair chats" };
  if (pathname === "/notifications") return { title: "Notifications", subtitle: "Repair updates" };
  if (pathname === "/profile") return { title: "Profile", subtitle: "Your account details" };
  if (pathname === "/contact") return { title: "Contact", subtitle: "Message the shop" };
  if (pathname.startsWith("/admin/repairs") || pathname === "/admin") return { title: "Admin repairs", subtitle: "Repair queue and status" };
  if (pathname.startsWith("/admin")) return { title: "Admin", subtitle: "Repair shop" };
  if (pathname.startsWith("/auth")) return { title: "Account", subtitle: "Log in or create an account" };
  return { title: storeName || "FixHub Isabela", subtitle: "Repair shop" };
}

const TAB_ROOTS = new Set(["/", "/track-repair", "/repairs", "/admin/repairs", "/admin", "/profile", "/auth"]);

export default function NativeAppHeader() {
  const { user, isAdmin } = useAuth();
  const { settings } = useStoreSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const meta = getRouteMeta(location.pathname, settings.storeName);
  const showBack = !TAB_ROOTS.has(location.pathname);
  const messagesRoute = isAdmin ? "/admin/messages" : "/messages";

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-950/95 backdrop-blur-xl md:hidden">
      <div className="flex items-center gap-2 px-3 py-2.5">
        {showBack ? (
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Go back"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-white"
          >
            <ArrowLeft size={18} />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{meta.title}</p>
          <p className="truncate text-xs text-slate-400">{meta.subtitle}</p>
        </div>
        {user ? (
          <>
            <Link
              to={messagesRoute}
              aria-label="Messages"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-white"
            >
              <MessageSquare size={18} />
            </Link>
            <Link
              to="/notifications"
              aria-label="Notifications"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-white"
            >
              <Bell size={18} />
            </Link>
          </>
        ) : null}
      </div>
    </header>
  );
}
