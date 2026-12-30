import { AnimatePresence, motion } from "framer-motion";
import { Capacitor } from "@capacitor/core";
import { Menu, X } from "lucide-react";
import { Outlet, useLocation } from "react-router-dom";
import { useMemo, useState } from "react";
import MobileBottomNav from "../components/layout/MobileBottomNav";
import Navbar from "../components/layout/Navbar";
import NativeAppHeader from "../components/layout/NativeAppHeader";
import AdminSidebar from "../components/layout/AdminSidebar";

const pageLabels = {
  "/admin": "Repairs",
  "/admin/repairs": "Repairs",
  "/admin/queue": "Walk-in queue",
  "/admin/inventory": "Inventory",
  "/admin/estimate": "Estimate rates",
  "/admin/costing": "Costing / profit",
  "/admin/customers": "Customers",
  "/admin/backup": "CSV backup",
  "/admin/messages": "Messages",
  "/admin/activity-log": "Activity Log",
  "/admin/settings": "Settings"
};

export default function AdminLayout() {
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const isNativeApp = Capacitor.isNativePlatform();
  const currentLabel = useMemo(() => pageLabels[location.pathname] || "Repairs", [location.pathname]);

  if (isNativeApp) {
    return (
      <div className="min-h-screen pb-[calc(6rem+env(safe-area-inset-bottom))]">
        <NativeAppHeader />
        <div className="page-shell py-3">
          <main className="min-w-0">
            <Outlet />
          </main>
        </div>
        <MobileBottomNav />
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-28 md:pb-0">
      <Navbar />
      <div className="admin-shell py-6 lg:py-8">
        <div className="fx-card mb-4 flex items-center justify-between gap-3 rounded-[28px] px-4 py-4 lg:hidden">
          <div>
            <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Admin</p>
            <p className="mt-1 font-semibold text-white">{currentLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="fx-icon-btn" aria-label="Open admin menu"
          >
            <Menu size={18} />
          </button>
        </div>

        <div className="grid gap-6 xl:grid-cols-[300px_minmax(0,1fr)] 2xl:grid-cols-[320px_minmax(0,1fr)]">
          <div className="hidden lg:block">
            <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto no-scrollbar">
              <AdminSidebar />
            </div>
          </div>
          <main className="min-w-0">
            <Outlet />
          </main>
        </div>
      </div>

      <AnimatePresence>
        {sidebarOpen && (
          <>
            <motion.button
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 z-40 backdrop-blur-sm lg:hidden" style={{ background: "rgba(2,6,23,0.55)" }}
            />
            <motion.aside
              initial={{ x: -320, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -320, opacity: 0 }}
              transition={{ type: "spring", stiffness: 280, damping: 28 }}
              className="fixed inset-y-0 left-0 z-50 w-[88vw] max-w-[340px] overflow-y-auto p-4 lg:hidden" style={{ background: "var(--fx-win)" }}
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
            </motion.aside>
          </>
        )}
      </AnimatePresence>
      <MobileBottomNav />
    </div>
  );
}
