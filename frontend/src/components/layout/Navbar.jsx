import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { Menu, X } from "lucide-react";
import NotificationBell from "./NotificationBell";
import ThemePicker from "./ThemePicker";
import FixHubLogo from "../common/FixHubLogo";
import { useAuth } from "../../context/AuthContext";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { useChat } from "../../context/ChatContext";
import { resolveMediaUrl } from "../../utils/media";

// Phase 2 repair-only navigation.
function navPillClass({ isActive }) {
  return `fx-nav-pill${isActive ? " is-active" : ""}`;
}

export default function Navbar() {
  const { user, isAdmin, logout } = useAuth();
  const { settings } = useStoreSettings();
  const { unreadChatCount } = useChat();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const isNativeApp = Capacitor.isNativePlatform();

  const links = [
    { to: "/", label: "Repair", end: true },
    { to: "/track-repair", label: "Track" },
    { to: "/estimate", label: "Estimate" },
    { to: "/queue", label: "Queue" },
    { to: "/bidding", label: "Bidding" },
    ...(user && !isAdmin ? [{ to: "/repairs", label: "My repairs" }] : []),
    ...(isAdmin ? [{ to: "/admin/repairs", label: "Admin" }] : []),
    ...(user ? [{ to: isAdmin ? "/admin/messages" : "/messages", label: "Messages" }] : []),
    { to: "/contact", label: "Contact" },
    ...(!isNativeApp ? [{ to: "/download", label: "App" }] : [])
  ];

  async function handleLogout() {
    setMenuOpen(false);
    await logout();
    navigate("/");
  }

  return (
    <header className="fx-topbar">
      <div className="page-shell py-2">
        <div className="flex items-center gap-3">
          <Link to="/" className="flex min-w-0 flex-1 items-center lg:flex-none" aria-label="FixHub Isabela home">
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

          <nav className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 lg:flex xl:gap-1" aria-label="Main">
            {links.map((link) => (
              <NavLink key={link.to + link.label} to={link.to} end={link.end} className={navPillClass}>
                {link.label}
                {link.label === "Messages" && unreadChatCount ? (
                  <span className="fx-nav-badge ml-1.5">{unreadChatCount > 9 ? "9+" : unreadChatCount}</span>
                ) : null}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
            <ThemePicker />
            {user ? <NotificationBell /> : null}
            {user ? (
              <>
                <Link
                  to="/profile"
                  className="fx-btn-ghost hidden !px-4 !py-2 md:inline-flex"
                >
                  {user.name?.split(" ")[0] || "Profile"}
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="fx-btn-ghost hidden !px-4 !py-2 md:inline-flex"
                >
                  Log out
                </button>
              </>
            ) : (
              <Link
                to="/auth"
                className="fx-btn-primary hidden !px-5 !py-2 md:inline-flex"
              >
                Log in
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMenuOpen((current) => !current)}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              className="fx-icon-btn lg:hidden"
            >
              {menuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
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
            {user ? (
              <>
                <NavLink to="/profile" onClick={() => setMenuOpen(false)} className={navPillClass}>
                  My profile
                </NavLink>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="fx-nav-pill text-left"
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
