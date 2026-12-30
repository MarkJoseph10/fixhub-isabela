import { Link, useLocation } from "react-router-dom";
import { Bell, CircleHelp, Home, SearchCheck, UserRound, Wrench } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useNotifications } from "../../context/NotificationContext";

// Phase 2 repair-only bottom nav. Every tab opens a real page.
export default function MobileBottomNav() {
  const { user, isAdmin } = useAuth();
  const { unreadCount } = useNotifications();
  const location = useLocation();

  const tabs = isAdmin
    ? [
        { label: "Repairs", to: "/admin/repairs", icon: Wrench },
        { label: "Messages", to: "/admin/messages", icon: CircleHelp },
        { label: "Alerts", to: "/notifications", icon: Bell, badge: unreadCount },
        { label: "Profile", to: "/profile", icon: UserRound }
      ]
    : [
        { label: "Home", to: "/", icon: Home },
        { label: "Track", to: "/track-repair", icon: SearchCheck },
        { label: "Repair", to: user ? "/repairs" : "/#book", icon: Wrench },
        user
          ? { label: "Alerts", to: "/notifications", icon: Bell, badge: unreadCount }
          : { label: "Contact", to: "/contact", icon: CircleHelp },
        { label: "Profile", to: user ? "/profile" : "/auth", icon: UserRound }
      ];

  return (
    <nav
      aria-label="Mobile"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-slate-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
    >
      <div className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map(({ label, to, icon: Icon, badge }) => {
          const active =
            to === "/" ? location.pathname === "/" : location.pathname === to || location.pathname.startsWith(`${to}/`);
          return (
            <Link
              key={label}
              to={to}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-h-[3.5rem] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium transition ${
                active ? "text-white" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <span className="relative">
                <Icon size={20} />
                {badge ? (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white">
                    {badge > 9 ? "9+" : badge}
                  </span>
                ) : null}
              </span>
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
