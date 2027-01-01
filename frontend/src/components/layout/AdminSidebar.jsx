import { Archive, Ban, Boxes, Megaphone, Calculator, Clock3, Download, Gavel, Home, MessageSquare, Settings2, Ticket, TrendingUp, Users, Wrench } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { useChat } from "../../context/ChatContext";
import { useNotifications } from "../../context/NotificationContext";
import { resolveMediaUrl } from "../../utils/media";
import FixHubLogo from "../common/FixHubLogo";
import AccountCard from "./AccountCard";
import { ThemeGrid } from "./ThemePicker";

// Admin IA (Dec 31, 2026): grouped menu matching the Admin home groups.
// Every link opens its own clean page.
const groups = [
  {
    title: "Work today",
    links: [
      { to: "/admin", label: "Admin home", icon: Home, end: true },
      { to: "/admin/repairs", label: "Pending bookings", icon: Wrench, end: true },
      { to: "/admin/repairs/completed", label: "Completed archive", icon: Archive },
      { to: "/admin/repairs/cancelled", label: "Cancelled archive", icon: Ban },
      { to: "/admin/queue", label: "Walk-in queue", icon: Ticket },
      { to: "/admin/bidding", label: "Bidding", icon: Gavel },
      { to: "/admin/messages", label: "Messages", icon: MessageSquare },
      { to: "/admin/technicians", label: "Technicians", icon: Wrench },
      { to: "/admin/users", label: "Users", icon: Users },
      { to: "/admin/customers", label: "Customers", icon: Users }
    ]
  },
  {
    title: "Money and stock",
    links: [
      { to: "/admin/inventory", label: "Inventory", icon: Boxes },
      { to: "/admin/estimate", label: "Estimate rates", icon: Calculator },
      { to: "/admin/costing", label: "Costing / profit", icon: TrendingUp },
      { to: "/admin/backup", label: "Backup", icon: Download }
    ]
  },
  {
    title: "Shop",
    links: [
      { to: "/admin/growth", label: "Growth / FB posts", icon: Megaphone },
      { to: "/admin/activity-log", label: "Activity log", icon: Clock3 },
      { to: "/admin/settings", label: "Settings", icon: Settings2 },
      { to: "/", label: "Repair page (public)", icon: Home, end: true }
    ]
  }
];

export default function AdminSidebar({ onNavigate }) {
  const { settings } = useStoreSettings();
  const { unreadChatCount } = useChat();
  const { unreadCount } = useNotifications();

  return (
    <aside className="fx-sidebar h-fit">
      <div className="mb-4 rounded-2xl border p-3" style={{ borderColor: "var(--fx-line)", background: "var(--fx-chip)" }}>
        {settings.logo?.url ? (
          <div className="flex items-center gap-3">
            <img src={resolveMediaUrl(settings.logo.url)} alt={settings.logo.alt || settings.storeName} className="h-11 w-11 rounded-2xl object-cover" />
            <div>
              <p className="fx-eyebrow">Repair shop</p>
              <p className="font-bold">{settings.storeName}</p>
            </div>
          </div>
        ) : (
          <FixHubLogo size={44} subtitle="Admin · repair shop" />
        )}
      </div>
      {groups.map((group) => (
        <div key={group.title} className="mb-4">
          <p className="fx-eyebrow mb-2 px-1">{group.title}</p>
          <nav className="space-y-1" aria-label={group.title}>
            {group.links.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={`${group.title}-${to}-${label}`}
                to={to}
                end={Boolean(end)}
                onClick={onNavigate}
                className={({ isActive }) => `fx-side-link${isActive ? " is-active" : ""}`}
              >
                <span className="fx-side-ic"><Icon size={16} /></span>
                <span className="flex-1">{label}</span>
                {label === "Messages" && unreadChatCount ? (
                  <span className="fx-nav-badge" aria-label={`${unreadChatCount} unread messages`}>{unreadChatCount > 9 ? "9+" : unreadChatCount}</span>
                ) : null}
              </NavLink>
            ))}
          </nav>
        </div>
      ))}
      <div className="mt-5 border-t pt-4" style={{ borderColor: "var(--fx-line)" }}>
        <AccountCard onNavigate={onNavigate} />
      </div>
      <div className="mt-5 border-t pt-4" style={{ borderColor: "var(--fx-line)" }}>
        <p className="fx-eyebrow mb-3 px-1">Theme</p>
        <ThemeGrid />
      </div>
    </aside>
  );
}
