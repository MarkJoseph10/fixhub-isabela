import { Capacitor } from "@capacitor/core";
import { Menu, X } from "lucide-react";
import { Outlet, useLocation } from "react-router-dom";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import MobileBottomNav from "../components/layout/MobileBottomNav";
import Navbar from "../components/layout/Navbar";
const NativeAppHeader = lazy(() => import("../components/layout/NativeAppHeader"));
import AdminSidebar from "../components/layout/AdminSidebar";

const pageLabels = [
  ["/admin/repairs/completed", "Completed archive"],
  ["/admin/repairs/cancelled", "Cancelled archive"],
  ["/admin/repairs/", "Repair job"],
  ["/admin/repairs", "Pending bookings"],
  ["/admin/queue/new", "New walk-in"],
  ["/admin/queue", "Walk-in queue"],
  ["/admin/bidding/new", "New listing"],
  ["/admin/bidding/bans", "Banned bidders"],
  ["/admin/bidding/", "Listing detail"],
  ["/admin/bidding", "Bidding"],
  ["/admin/inventory/new", "Add part"],
  ["/admin/inventory/", "Edit part"],
  ["/admin/inventory", "Inventory"],
  ["/admin/estimate/new", "Add rate"],
  ["/admin/estimate/", "Edit rate"],
  ["/admin/estimate", "Estimate rates"],
  ["/admin/costing/warranty", "Warranty list"],
  ["/admin/costing/repairs", "Costing per repair"],
  ["/admin/costing", "Costing / profit"],
  ["/admin/technicians", "Technicians"],
  ["/admin/users", "Users"],
  ["/admin/customers/history", "Customer history"],
  ["/admin/customers", "Customers"],
  ["/admin/backup/restore", "Restore backup"],
  ["/admin/backup", "Backup / export"],
  ["/admin/growth/links", "Share links"],
  ["/admin/growth/checklist", "Growth checklist"],
  ["/admin/growth", "Growth / FB posts"],
  ["/admin/messages", "Messages"],
  ["/admin/activity-log", "Activity log"],
  ["/admin/settings/shop", "Shop settings"],
  ["/admin/settings/payment", "Payment settings"],
  ["/admin/settings/warranty", "Warranty settings"],
  ["/admin/settings/app", "App settings"],
  ["/admin/settings", "Settings"],
  ["/admin", "Admin home"]
];

export default function AdminLayout() {
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const isNativeApp = Capacitor.isNativePlatform();
  useEffect(() => { setSidebarOpen(false); }, [location.pathname]);
  const currentLabel = useMemo(() => pageLabels.find(([prefix]) => location.pathname === prefix || location.pathname.startsWith(prefix))?.[1] || "Admin home", [location.pathname]);
  // Booking pages carry their own header; a second label card only
  // pushes booking cards down (audit gap 11). Keep the admin Menu.
  const isRepairsRoute = location.pathname.startsWith("/admin/repairs");

  if (isNativeApp) {
    return (
      <div className="min-h-[100dvh] pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))]">
        <Suspense fallback={null}><NativeAppHeader /></Suspense>
        <div className="page-shell py-3">
          {/* Audit Dec 31, 2026: native admin had no way to reach 8 of 11
              admin pages (bottom nav only). Same drawer as mobile web. */}
          <div className={isRepairsRoute ? "mb-2 flex items-center justify-end" : "fx-card mb-3 flex items-center justify-between gap-3 rounded-[22px] px-4 py-2.5"}>
            {!isRepairsRoute ? (
            <div>
              <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Admin</p>
              <p className="mt-1 font-semibold text-white">{currentLabel}</p>
            </div>
            ) : null}
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="fx-btn-ghost inline-flex min-h-[44px] !px-3.5 !py-2" aria-label="Open admin menu"
            >
              <Menu size={16} /> Menu
            </button>
          </div>
          <main key={location.pathname} className="fx-page-in min-w-0">
            <Outlet />
          </main>
        </div>
        {sidebarOpen && (
          <>
            <button
              type="button"
              aria-label="Close admin menu"
              onClick={() => setSidebarOpen(false)}
              className="fx-drawer-backdrop fixed inset-0 z-40 backdrop-blur-sm" style={{ background: "rgba(2,6,23,0.55)" }}
            />
            <aside
              className="fx-drawer fx-scroll fixed inset-y-0 left-0 z-50 w-[88vw] max-w-[340px] overflow-y-auto p-4" style={{ background: "var(--fx-win)" }}
            >
              <div className="fx-card mb-4 flex items-center justify-between rounded-2xl px-4 py-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Admin menu</p>
                  <p className="mt-1 font-semibold text-white">{currentLabel}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSidebarOpen(false)}
                  className="fx-icon-btn" aria-label="Close admin menu"
                >
                  <X size={18} />
                </button>
              </div>
              <AdminSidebar onNavigate={() => setSidebarOpen(false)} />
            </aside>
          </>
        )}
        <MobileBottomNav />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:pb-0">
      <Navbar />
      <div className="admin-shell py-6 lg:py-8">
        <div className={isRepairsRoute ? "mb-2 flex items-center justify-end lg:hidden" : "fx-card mb-4 flex items-center justify-between gap-3 rounded-[22px] px-4 py-2.5 lg:hidden"}>
          {!isRepairsRoute ? (
          <div>
            <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Admin</p>
            <p className="mt-1 font-semibold text-white">{currentLabel}</p>
          </div>
          ) : null}
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="fx-btn-ghost inline-flex min-h-[44px] !px-3.5 !py-2" aria-label="Open admin menu"
          >
            <Menu size={16} /> Menu
          </button>
        </div>

        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)] 2xl:grid-cols-[320px_minmax(0,1fr)]">
          <div className="hidden lg:block">
            <div className="sticky top-24 max-h-[calc(100dvh-7rem)] fx-scroll overflow-y-auto pr-1">
              <AdminSidebar />
            </div>
          </div>
          <main key={location.pathname} className="fx-page-in min-w-0">
            <Outlet />
          </main>
        </div>
      </div>

      {sidebarOpen && (
        <>
          <button
            type="button"
            aria-label="Close admin menu"
            onClick={() => setSidebarOpen(false)}
            className="fx-drawer-backdrop fixed inset-0 z-40 backdrop-blur-sm lg:hidden" style={{ background: "rgba(2,6,23,0.55)" }}
          />
          <aside
            className="fx-drawer fx-scroll fixed inset-y-0 left-0 z-50 w-[88vw] max-w-[340px] overflow-y-auto p-4 lg:hidden" style={{ background: "var(--fx-win)" }}
          >
            <div className="fx-card mb-4 flex items-center justify-between rounded-2xl px-4 py-3">
              <div>
                <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Admin menu</p>
                <p className="mt-1 font-semibold text-white">{currentLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="fx-icon-btn" aria-label="Close admin menu"
              >
                <X size={18} />
              </button>
            </div>
            <AdminSidebar onNavigate={() => setSidebarOpen(false)} />
          </aside>
        </>
      )}
      <MobileBottomNav />
    </div>
  );
}
