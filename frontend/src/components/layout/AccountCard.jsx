import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LoaderCircle, LogOut, Settings2, UserRound } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

// Visible account block (MJ Jan 1, 2027): name, role, Profile,
// Settings, and a clearly labeled Log out with a confirm step, so
// nobody has to hunt through menus to sign out. Used on the Profile
// page and in the admin sidebar/drawer. Log out clears the session
// and private local data (AuthContext), then lands on Log in so the
// next account can sign in right away.
export function roleLabel(user) {
  if (!user) return "";
  if (user.role === "admin") return "Admin";
  if (user.role === "technician") return "Technician";
  if (user.role === "seller") return "Seller";
  return "Customer";
}

export default function AccountCard({ user: userProp = null, onNavigate = null, showProfileLink = true }) {
  const { user: authUser, isAdmin, logout } = useAuth();
  const user = userProp || authUser;
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  if (!user) return null;

  const settingsTo = isAdmin || user.role === "admin" ? "/admin/settings" : user.role === "technician" ? "/technician/profile" : "/profile#account-settings";
  const settingsLabel = isAdmin || user.role === "admin" ? "Shop settings" : "Account settings";

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
      setConfirming(false);
      onNavigate?.();
      navigate("/auth");
    }
  }

  return (
    <section aria-label="Your account" className="rounded-2xl border p-3" style={{ borderColor: "var(--fx-line)", background: "var(--fx-chip)" }}>
      <p className="fx-eyebrow">Your account</p>
      <p className="mt-1.5 truncate font-bold text-white">{user.name || "FixHub user"}</p>
      <p className="mt-0.5 truncate text-xs text-slate-400">
        {roleLabel(user)}{user.email ? ` · ${user.email}` : ""}
      </p>
      <div className="mt-3 grid gap-2">
        {showProfileLink ? (
          <Link
            to={user.role === "technician" ? "/technician/profile" : "/profile"}
            onClick={onNavigate || undefined}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
          >
            <UserRound size={15} /> Profile
          </Link>
        ) : null}
        <Link
          to={settingsTo}
          onClick={onNavigate || undefined}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
        >
          <Settings2 size={15} /> {settingsLabel}
        </Link>
        {confirming ? (
          <div className="rounded-2xl border border-rose-300/30 bg-rose-400/10 p-3">
            <p className="text-sm font-semibold text-white">Log out of FixHub?</p>
            <p className="mt-1 text-xs leading-5 text-rose-100">
              Your session and private data on this device will be cleared. You can log in again anytime.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-rose-500 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {loggingOut ? <LoaderCircle size={15} className="animate-spin" /> : <LogOut size={15} />}
                Yes, log out
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => setConfirming(false)}
                className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white"
              >
                Stay logged in
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-rose-300/30 bg-rose-400/10 px-4 py-2.5 text-sm font-bold text-rose-100 transition hover:bg-rose-400/20"
          >
            <LogOut size={15} /> Log out
          </button>
        )}
      </div>
    </section>
  );
}
