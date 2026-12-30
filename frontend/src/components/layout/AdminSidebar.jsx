import { Boxes, Calculator, Clock3, Download, Home, MessageSquare, Settings2, Ticket, TrendingUp, Users, Wrench } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import { resolveMediaUrl } from "../../utils/media";

// Phase 2: admin is repair-focused. Repairs first, then messages,
// customers, activity, and settings. No products/orders/dropshipping.
const links = [
  { to: "/admin/repairs", label: "Repairs", icon: Wrench },
  { to: "/admin/queue", label: "Walk-in queue", icon: Ticket },
  { to: "/admin/inventory", label: "Inventory", icon: Boxes },
  { to: "/admin/estimate", label: "Estimate rates", icon: Calculator },
  { to: "/admin/costing", label: "Costing / kita", icon: TrendingUp },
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
    <aside className="glass-panel h-fit rounded-3xl p-4 shadow-ambient">
      <div className="mb-4 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
        <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-brand-500 to-orange-400 text-sm font-bold text-white">
          {settings.logo?.url ? (
            <img src={resolveMediaUrl(settings.logo.url)} alt={settings.logo.alt || settings.storeName} className="h-full w-full object-cover" />
          ) : (
            settings.storeName.slice(0, 2).toUpperCase()
          )}
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-slate-400">Repair shop</p>
          <p className="font-semibold text-white">{settings.storeName}</p>
        </div>
      </div>
      <p className="mb-4 text-xs uppercase tracking-[0.3em] text-slate-400">Admin</p>
      <nav className="space-y-2">
        {links.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-2xl px-4 py-3 text-sm transition ${
                isActive ? "bg-brand-500 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"
              }`
            }
          >
            <Icon size={16} />
            {label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
