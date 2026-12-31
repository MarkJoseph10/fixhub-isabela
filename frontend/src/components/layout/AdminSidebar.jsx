import { Boxes, Megaphone, Calculator, Clock3, Download, Gavel, Home, MessageSquare, Settings2, Ticket, TrendingUp, Users, Wrench } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { resolveMediaUrl } from "../../utils/media";
import FixHubLogo from "../common/FixHubLogo";
import { ThemeGrid } from "./ThemePicker";

// Phase 2: admin is repair-focused. Repairs first, then messages,
// customers, activity, and settings. No products/orders/dropshipping.
const links = [
  { to: "/admin/repairs", label: "Repairs", icon: Wrench },
  { to: "/admin/queue", label: "Walk-in queue", icon: Ticket },
  { to: "/admin/bidding", label: "Bidding", icon: Gavel },
  { to: "/admin/growth", label: "Growth / FB posts", icon: Megaphone },
  { to: "/admin/inventory", label: "Inventory", icon: Boxes },
  { to: "/admin/estimate", label: "Estimate rates", icon: Calculator },
  { to: "/admin/costing", label: "Costing / profit", icon: TrendingUp },
  { to: "/admin/customers", label: "Customers", icon: Users },
  { to: "/admin/backup", label: "CSV backup", icon: Download },
  { to: "/admin/messages", label: "Messages", icon: MessageSquare },
  { to: "/admin/activity-log", label: "Activity Log", icon: Clock3 },
  { to: "/admin/settings", label: "Settings", icon: Settings2 },
  { to: "/", label: "Repair page", icon: Home }
];

export default function AdminSidebar({ onNavigate }) {
  const { settings } = useStoreSettings();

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
      <p className="fx-eyebrow mb-3 px-1">Admin menu</p>
      <nav className="space-y-1">
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            onClick={onNavigate}
            className={({ isActive }) => `fx-side-link${isActive ? " is-active" : ""}`}
          >
            <span className="fx-side-ic"><Icon size={16} /></span>
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-5 border-t pt-4" style={{ borderColor: "var(--fx-line)" }}>
        <p className="fx-eyebrow mb-3 px-1">Theme</p>
        <ThemeGrid />
      </div>
    </aside>
  );
}
