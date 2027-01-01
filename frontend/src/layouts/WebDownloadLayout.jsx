import { Download, ExternalLink, LayoutDashboard, LogIn } from "lucide-react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useStoreSettings } from "../context/StoreSettingsContext";
import { resolveMediaUrl } from "../utils/media";
import { resolveAndroidDownloadUrl } from "../utils/androidDownload";
import FixHubLogo from "../components/common/FixHubLogo";
import ThemePicker from "../components/layout/ThemePicker";
import { getRoleHomePath } from "../utils/authRedirect";

const portalLinks = [
  { to: "/download", label: "Download" },
  { to: "/auth", label: "Login" },
  { to: "/privacy-policy", label: "Privacy" },
  { to: "/track-repair", label: "Track repair" },
  { to: "/terms", label: "Terms" },
  { to: "/contact", label: "Support" }
];

function PortalLink({ to, label }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => `fx-nav-pill${isActive ? " is-active" : ""}`}
    >
      {label}
    </NavLink>
  );
}

export default function WebDownloadLayout() {
  const { settings } = useStoreSettings();
  const { user, isAuthenticated } = useAuth();
  const downloadUrl = resolveAndroidDownloadUrl(settings);
  const logoUrl = resolveMediaUrl(settings.logo?.url || "");
  const storeName = settings.storeName || "FixHub Isabela";
  const accountPath = getRoleHomePath(user);
  const accountLabel = user?.role === "admin" ? "Admin repairs" : "My repairs";

  return (
    <div className="min-h-[100dvh]">
      <header className="page-shell pt-4 sm:pt-6">
        <div className="glass-panel rounded-[28px] border border-white/10 px-4 py-4 shadow-ambient sm:px-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              {logoUrl ? (
                <span className="flex items-center gap-3">
                  <img src={logoUrl} alt={`${storeName} logo`} className="h-12 w-12 rounded-2xl object-cover" />
                  <span>
                    <span className="fx-eyebrow block">Android app</span>
                    <span className="block text-lg font-semibold text-white sm:text-xl">{storeName} download portal</span>
                  </span>
                </span>
              ) : (
                <span>
                  <FixHubLogo size={46} subtitle="Android app download" />
                  <span className="sr-only">{storeName} download portal</span>
                </span>
              )}
              <span className="ml-auto lg:ml-0"><ThemePicker /></span>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between lg:justify-end">
              <nav className="flex flex-wrap gap-2">
                {portalLinks.map((item) => (
                  <PortalLink key={item.to} to={item.to} label={item.label} />
                ))}
              </nav>

              <a
                href={downloadUrl}
                target="_blank"
                rel="noreferrer"
                className="fx-btn-primary !px-4 !py-2.5"
              >
                <Download size={16} />
                Download APK
              </a>
              {isAuthenticated ? (
                <NavLink
                  to={accountPath}
                  className="fx-btn-ghost !px-4 !py-2.5"
                >
                  <LayoutDashboard size={16} />
                  {accountLabel}
                </NavLink>
              ) : (
                <NavLink
                  to="/auth"
                  className="fx-btn-ghost !px-4 !py-2.5"
                >
                  <LogIn size={16} />
                  Login / Sign up
                </NavLink>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="pb-10 sm:pb-14">
        <Outlet />
      </main>

      <footer className="page-shell pb-8 sm:pb-10">
        <div className="rounded-[28px] border border-white/10 bg-slate-950/45 px-5 py-5 text-sm text-slate-300 shadow-ambient backdrop-blur-xl">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.3em] text-slate-500">Need help?</p>
              <p className="mt-2 max-w-2xl">
                Download the Android app from this portal, then install it on your phone. If Android blocks the first install,
                allow installs from your browser or file manager and try again.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <NavLink
                to="/contact"
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-slate-100 transition hover:bg-white/10"
              >
                <ExternalLink size={15} />
                Contact the shop
              </NavLink>
              <a
                href={downloadUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-400/10 px-4 py-2 text-cyan-100 transition hover:bg-cyan-400/15"
              >
                <Download size={15} />
                Latest APK
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
