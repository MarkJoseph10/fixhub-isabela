import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { Menu, Wrench, X } from "lucide-react";
import NotificationBell from "./NotificationBell";
import { useAuth } from "../../context/AuthContext";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { resolveMediaUrl } from "../../utils/media";

// Phase 2 repair-only navigation.
function navPillClass({ isActive }) {
  return `whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition ${
    isActive ? "bg-brand-500 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"
  }`;
}

export default function Navbar() {
  const { user, isAdmin, logout } = useAuth();
  const { settings } = useStoreSettings();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const isNativeApp = Capacitor.isNativePlatform();

  const links = [
    { to: "/", label: "Repair", end: true },
    { to: "/track-repair", label: "Track repair" },
    { to: "/estimate", label: "Estimate" },
    { to: "/queue", label: "Queue" },
    ...(user && !isAdmin ? [{ to: "/repairs", label: "My repairs" }] : []),
    ...(isAdmin ? [{ to: "/admin/repairs", label: "Admin repairs" }] : []),
    ...(user ? [{ to: isAdmin ? "/admin/messages" : "/messages", label: "Messages" }] : []),
    { to: "/contact", label: "Contact" },
    ...(!isNativeApp ? [{ to: "/download", label: "Download app" }] : [])
  ];

  async function handleLogout() {
    setMenuOpen(false);
    await logout();
    navigate("/");
  }

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-950/80 backdrop-blur-xl">
      <div className="page-shell py-2.5 sm:py-3">
        <div className="flex items-center gap-3">
          <Link to="/" className="flex min-w-0 flex-1 items-center gap-2.5 lg:flex-none">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-brand-500 to-orange-400 font-bold text-white">
              {settings.logo?.url ? (
                <img src={resolveMediaUrl(settings.logo.url)} alt={settings.logo.alt || settings.storeName} className="h-full w-full object-cover" />
              ) : (
                <Wrench size={18} />
              )}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[11px] uppercase tracking-[0.16em] text-slate-400">
                {settings.storeName}
              </span>
              <span className="block text-sm font-semibold leading-tight text-white">
                Cellphone &amp; Laptop Repair
              </span>
            </span>
          </Link>

          <nav className="hidden flex-1 items-center justify-center gap-1 lg:flex" aria-label="Main">
            {links.map((link) => (
              <NavLink key={link.to + link.label} to={link.to} end={link.end} className={navPillClass}>
                {link.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-2 lg:ml-0">
            {user ? <NotificationBell /> : null}
            {user ? (
              <>
                <Link
                  to="/profile"
                  className="hidden h-10 items-center rounded-full border border-white/10 bg-white/5 px-4 text-sm font-medium text-white transition hover:bg-white/10 md:inline-flex"
                >
                  {user.name?.split(" ")[0] || "Profile"}
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="hidden h-10 items-center rounded-full border border-white/10 bg-white/5 px-4 text-sm font-medium text-slate-200 transition hover:bg-white/10 md:inline-flex"
                >
                  Log out
                </button>
              </>
            ) : (
              <Link
                to="/auth"
                className="hidden h-10 items-center rounded-full bg-brand-500 px-4 text-sm font-semibold text-white transition hover:bg-brand-600 md:inline-flex"
              >
                Log in
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMenuOpen((current) => !current)}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white lg:hidden"
            >
              {menuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {menuOpen ? (
          <nav className="mt-3 grid gap-1 border-t border-white/10 pt-3 lg:hidden" aria-label="Mobile">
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
            {user ? (
              <>
                <NavLink to="/profile" onClick={() => setMenuOpen(false)} className={navPillClass}>
                  My profile
                </NavLink>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-full px-3.5 py-2 text-left text-sm font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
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
