import { lazy, Suspense } from "react";
import { Outlet } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import Footer from "../components/layout/Footer";
import MobileBottomNav from "../components/layout/MobileBottomNav";
import Navbar from "../components/layout/Navbar";
const NativeAppHeader = lazy(() => import("../components/layout/NativeAppHeader"));

// Phase 2: the public repair page, tracking, and contact are open without
// an account on web and in the app. Account pages guard themselves.
export default function StoreLayout() {
  const isNativeApp = Capacitor.isNativePlatform();

  return (
    <div className={`min-h-screen ${isNativeApp ? "pb-[calc(6rem+env(safe-area-inset-bottom))]" : "pb-28 md:pb-0"}`}>
      {isNativeApp ? <Suspense fallback={null}><NativeAppHeader /></Suspense> : <Navbar />}
      <Outlet />
      {!isNativeApp ? (
        <div className="hidden md:block">
          <Footer />
        </div>
      ) : null}
      <MobileBottomNav />
    </div>
  );
}
