import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { MessageSquare, UserRound, Wallet, Wrench } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../context/ChatContext";

// Technician-only shell (sample screen 5): orange role bar, labeled
// bottom nav My jobs / Messages / Earnings / Profile. No admin links,
// no Assign technician anywhere in this layout.
const TABS = [
  { label: "My jobs", to: "/technician", icon: Wrench, end: true },
  { label: "Messages", to: "/technician/messages", icon: MessageSquare },
  { label: "Earnings", to: "/technician/earnings", icon: Wallet },
  { label: "Profile", to: "/technician/profile", icon: UserRound }
];
export default function TechnicianLayout() {
  const { user } = useAuth();
  const { unreadChatCount } = useChat();
  const location = useLocation();
  return (
    <div className="fx-clean-scope min-h-[100dvh] pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-10">
      <header className="fx-topbar">
        <div className="page-shell flex items-center justify-between gap-3 py-3">
          <Link to="/technician" className="font-black tracking-tight">FixHub <span className="fx-acctext">Isabela</span></Link>
          <span className="fx-rolechip fx-rolechip-technician">Technician only</span>
        </div>
        <nav aria-label="Technician" className="page-shell hidden gap-2 pb-3 md:flex">
          {TABS.map(({ label, to, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `fx-nav-pill${isActive ? " is-active" : ""}`}>
              <Icon size={16} className="mr-1.5 inline" />{label}
            </NavLink>
          ))}
          <span className="ml-auto self-center text-sm fx-dim">{user?.name}</span>
        </nav>
      </header>
      <main key={location.pathname} className="page-shell fx-page-in py-5 sm:py-8">
        <div className="fx-rolebar fx-rolebar-technician mb-4">Technician only — jobs Admin assigned to you</div>
        <Outlet />
      </main>
      <nav aria-label="Technician mobile" className="fx-bottomnav md:hidden">
        <div className="fx-bottom-inner" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0,1fr))` }}>
          {TABS.map(({ label, to, icon: Icon, end }) => {
            const active = end ? location.pathname === to : location.pathname === to || location.pathname.startsWith(`${to}/`);
            return (
              <Link key={to} to={to} aria-current={active ? "page" : undefined} className={`fx-bottom-tab${active ? " is-active" : ""}`}>
                <span className="fx-bottom-pill relative"><Icon size={20} />
                  {label === "Messages" && unreadChatCount ? <span className="fx-bottom-badge">{unreadChatCount > 9 ? "9+" : unreadChatCount}</span> : null}
                </span>{label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
