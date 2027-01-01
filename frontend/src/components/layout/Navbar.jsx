import { useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { Menu, UserRound, X } from "lucide-react";
import NotificationBell from "./NotificationBell";
import ThemePicker from "./ThemePicker";
import FixHubLogo from "../common/FixHubLogo";
import { useAuth } from "../../context/AuthContext";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { useChat } from "../../context/ChatContext";
import useGuestContactUnread from "../../hooks/useGuestContactUnread";
import { resolveMediaUrl } from "../../utils/media";

// Phase 2 repair-only navigation.
function navPillClass({ isActive }) {
  return `fx-nav-pill${isActive ? " is-active" : ""}`;
}

export default function Navbar() {
  const { user, isAdmin, isTechnician, logout } = useAuth();
  const { settings } = useStoreSettings();
  const { unreadChatCount } = useChat();
  const { unread: guestContactUnread } = useGuestContactUnread();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Admin Pending list: booking cards first on phone. Profile/Log out
  // stay reachable in the Menu (and desktop top bar), not as a big row.
  const hidePhoneAccountRow = /^\/admin\/repairs(\/.*)?$/.test(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const isNativeApp = Capacitor.isNativePlatform();

  const links = [
    { to: "/", label: "Repair", end: true },
    { to: "/track-repair", label: "Track" },
    { to: "/estimate", label: "Estimate" },
    { to: "/queue", label: "Queue" },
    { to: "/bidding", label: "Bidding" },
    ...(isTechnician ? [{ to: "/technician", label: "My jobs" }] : user && !isAdmin ? [{ to: "/repairs", label: "My repairs" }] : []),
    ...(isAdmin ? [{ to: "/admin/repairs", label: "Admin" }] : []),
    ...(user ? [{ to: isAdmin ? "/admin/messages" : isTechnician ? "/technician/messages" : "/messages", label: "Messages" }] : []),
    { to: "/contact", label: "Contact" },
    ...(!isNativeApp ? [{ to: "/download", label: "App" }] : [])
  ];

  async function handleLogout() {
    setMenuOpen(false);
    await logout();
    navigate("/auth");
  }

  return (
    <header className="fx-topbar">
      <div className="page-shell py-2">
        <div className="flex items-center gap-3">
          <Link to="/" className="flex min-w-0 flex-1 shrink-0 items-center lg:flex-none" aria-label="FixHub Isabela home">
            {settings.logo?.url ? (
              <span className="flex items-center gap-2.5">
                <img src={resolveMediaUrl(settings.logo.url)} alt={settings.logo.alt || settings.storeName} className="h-9 w-9 shrink-0 rounded-xl object-cover" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold leading-tight">{settings.storeName}</span>
                  <span className="fx-logo-sub block">Phone, laptop &amp; PC services</span>
                </span>
              </span>
            ) : (
              <FixHubLogo size={38} subtitle="Phone, laptop & PC services" />
            )}
          </Link>

          <nav className="no-scrollbar hidden min-w-0 flex-1 items-center justify-start gap-0 overflow-x-auto lg:flex [&_.fx-nav-pill]:px-1.5 [&_.fx-nav-pill]:text-xs 2xl:[&_.fx-nav-pill]:px-3.5 2xl:[&_.fx-nav-pill]:text-sm" aria-label="Main">
            {links.map((link) => (
              <NavLink key={link.to + link.label} to={link.to} end={link.end} className={navPillClass}>
                {link.label}
                {link.label === "Messages" && unreadChatCount ? (
                  <span className="fx-nav-badge ml-1.5">{unreadChatCount > 9 ? "9+" : unreadChatCount}</span>
                ) : null}
                {link.label === "Contact" && guestContactUnread ? (
                  <span className="fx-nav-badge ml-1.5" aria-label={`${guestContactUnread} unread replies`}>
                    {guestContactUnread > 9 ? "9+" : guestContactUnread}
                  </span>
                ) : null}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
            <span className="hidden md:inline-flex"><ThemePicker /></span>
            {user ? <NotificationBell /> : null}
            {user ? (
              <>
                <Link
                  to={isTechnician ? "/technician/profile" : "/profile"}
                  aria-label={`Profile, ${user.name || "your account"}${isAdmin ? ", admin" : ""}`}
                  className="fx-btn-ghost hidden min-h-[44px] !px-3.5 !py-2 lg:inline-flex"
                >
                  <UserRound size={15} /> Profile
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="fx-btn-ghost hidden min-h-[44px] !px-3.5 !py-2 font-bold text-rose-100 lg:inline-flex"
                >
                  Log out
                </button>
              </>
            ) : (
              <Link
                to="/auth"
                className="fx-btn-primary hidden min-h-[44px] !px-4 !py-2 lg:inline-flex"
              >
                Log in
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMenuOpen((current) => !current)}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              className="fx-btn-ghost inline-flex min-h-[44px] !px-3.5 !py-2 lg:hidden"
            >
              {menuOpen ? <X size={16} /> : <Menu size={16} />} Menu
            </button>
          </div>
        </div>

        {/* Phone account row: Profile + Log out always visible and
            labeled, never squeezed into the logo row or hidden in
            the menu. Desktop keeps them in the top bar. */}
        <div className={`mt-2 gap-2 lg:hidden ${hidePhoneAccountRow ? "hidden" : "flex"}`}>
          {user ? (
            <>
              <Link
                to={isTechnician ? "/technician/profile" : "/profile"}
                aria-label={`Profile, ${user.name || "your account"}${isAdmin ? ", admin" : isTechnician ? ", technician" : ""}`}
                className="fx-btn-ghost inline-flex min-h-[48px] flex-1 !py-2.5"
              >
                <UserRound size={15} /> Profile
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="fx-btn-ghost inline-flex min-h-[48px] flex-1 !py-2.5 font-bold text-rose-100"
              >
                Log out
              </button>
            </>
          ) : (
            <Link to="/auth" className="fx-btn-primary inline-flex min-h-[48px] flex-1 !py-2.5">
              Log in / Create account
            </Link>
          )}
        </div>

        {menuOpen ? (
          <nav className="mt-3 grid gap-1 border-t pt-3 lg:hidden" style={{ borderColor: "var(--fx-line)" }} aria-label="Mobile">
            {links.map((link) => (
              <NavLink
                key={link.to + link.label}
                to={link.to}
                end={link.end}
                onClick={() => setMenuOpen(false)}
                className={navPillClass}
              >
                {link.label}
              </NavLink>
            ))}
            <NavLink to="/privacy-policy" onClick={() => setMenuOpen(false)} className={navPillClass}>
              Privacy policy
            </NavLink>
            <NavLink to="/terms" onClick={() => setMenuOpen(false)} className={navPillClass}>
              Terms
            </NavLink>
            <div className="flex items-center justify-between gap-2 px-3 py-1">
              <span className="whitespace-nowrap text-sm font-semibold">Light / dark / colors</span>
              <ThemePicker />
            </div>
            {user ? (
              <>
                <p className="px-3 pb-1 pt-2 text-xs text-slate-400">
                  Signed in as <span className="font-semibold text-white">{user.name || "FixHub user"}</span>
                  {isAdmin ? " · Admin" : isTechnician ? " · Technician" : " · Customer"}
                </p>
                <NavLink to="/profile" onClick={() => setMenuOpen(false)} className={navPillClass}>
                  Profile
                </NavLink>
                <NavLink to={isAdmin ? "/admin/settings" : "/profile#account-settings"} onClick={() => setMenuOpen(false)} className={navPillClass}>
                  {isAdmin ? "Shop settings" : "Account settings"}
                </NavLink>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="fx-nav-pill min-h-[48px] text-left font-bold text-rose-100"
                >
                  Log out
                </button>
              </>
            ) : (
              <NavLink to="/auth" onClick={() => setMenuOpen(false)} className={navPillClass}>
                Log in / Create account
              </NavLink>
            )}
          </nav>
        ) : null}
      </div>
    </header>
  );
}
