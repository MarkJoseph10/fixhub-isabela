import { lazy, Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import Footer from "../components/layout/Footer";
import MobileBottomNav from "../components/layout/MobileBottomNav";
import Navbar from "../components/layout/Navbar";
const NativeAppHeader = lazy(() => import("../components/layout/NativeAppHeader"));

// Phase 2: the public repair page, tracking, and contact are open without
// an account on web and in the app. Account pages guard themselves.
export default function StoreLayout() {
  const isNativeApp = Capacitor.isNativePlatform();
  const location = useLocation();

  return (
    <div className={`min-h-[100dvh] ${isNativeApp ? "pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))]" : "pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:pb-0"}`}>
      {isNativeApp ? <Suspense fallback={null}><NativeAppHeader /></Suspense> : <Navbar />}
      <div key={location.pathname} className="fx-page-in"><Outlet /></div>
      {!isNativeApp ? (
        <div className="hidden md:block">
          <Footer />
        </div>
      ) : null}
      <MobileBottomNav />
    </div>
  );
}
