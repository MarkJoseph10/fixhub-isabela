import { Component, lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import LoadingScreen from "./components/common/LoadingScreen";

// Native-only managers (push, back button, update prompt, network
// banner) are lazy chunks mounted only inside the APK, so website
// visitors never download Capacitor plugin code they cannot use.
const NativeAppUpdatePrompt = lazy(() => import("./components/layout/NativeAppUpdatePrompt"));
const NativeBackButtonHandler = lazy(() => import("./components/layout/NativeBackButtonHandler"));
const NativeNetworkBanner = lazy(() => import("./components/layout/NativeNetworkBanner"));
const NativePushManager = lazy(() => import("./components/layout/NativePushManager"));
import ProtectedRoute from "./routes/ProtectedRoute";
import BrandingBackground from "./components/layout/BrandingBackground";

// Phase 2 (Dec 30, 2026): FixHub Isabela is a solo repair shop, plus
// long-term bidding for tested units (MJ go Dec 30, 2026).
// Marketplace, seller, dropshipping, and installment pages are not routed
// anymore; their old URLs redirect to the repair pages so saved links and
// old app builds land somewhere useful instead of a blank screen. The page
// components stay on disk for now (see docs/phase2-repair-only.md).
const AdminLayout = lazy(() => import("./layouts/AdminLayout"));
const StoreLayout = lazy(() => import("./layouts/StoreLayout"));
const WebDownloadLayout = lazy(() => import("./layouts/WebDownloadLayout"));
const AdminRepairsPage = lazy(() => import("./pages/admin/AdminRepairsPage"));
const CustomersPage = lazy(() => import("./pages/admin/CustomersPage"));
const ActivityLogPage = lazy(() => import("./pages/admin/ActivityLogPage"));
const SettingsPage = lazy(() => import("./pages/admin/SettingsPage"));
const AdminInventoryPage = lazy(() => import("./pages/admin/AdminInventoryPage"));
const AdminQueuePage = lazy(() => import("./pages/admin/AdminQueuePage"));
const AdminEstimatePage = lazy(() => import("./pages/admin/AdminEstimatePage"));
const AdminCostingPage = lazy(() => import("./pages/admin/AdminCostingPage"));
const AdminBackupPage = lazy(() => import("./pages/admin/AdminBackupPage"));
const AdminBiddingPage = lazy(() => import("./pages/admin/AdminBiddingPage"));
const DashboardPage = lazy(() => import("./pages/admin/DashboardPage"));
const AuthPage = lazy(() => import("./pages/store/AuthPage"));
const FacebookAuthCallbackPage = lazy(() => import("./pages/store/FacebookAuthCallbackPage"));
const GoogleAuthCallbackPage = lazy(() => import("./pages/store/GoogleAuthCallbackPage"));
const ContactPage = lazy(() => import("./pages/store/ContactPage"));
const HomePage = lazy(() => import("./pages/store/HomePage"));
const TrackRepairPage = lazy(() => import("./pages/store/TrackRepairPage"));
const EstimatePage = lazy(() => import("./pages/store/EstimatePage"));
const QueuePage = lazy(() => import("./pages/store/QueuePage"));
const BiddingPage = lazy(() => import("./pages/store/BiddingPage"));
const BiddingDetailPage = lazy(() => import("./pages/store/BiddingDetailPage"));
const BiddingRulesPage = lazy(() => import("./pages/store/BiddingRulesPage"));
const AndroidDownloadPage = lazy(() => import("./pages/web/AndroidDownloadPage"));
const NotificationsPage = lazy(() => import("./pages/store/NotificationsPage"));
const ProfilePage = lazy(() => import("./pages/store/ProfilePage"));
const ResetPasswordPage = lazy(() => import("./pages/store/ResetPasswordPage"));
const MessagesPage = lazy(() => import("./pages/shared/MessagesPage"));
const RepairsPage = lazy(() => import("./pages/store/RepairsPage"));
const PrivacyPolicyPage = lazy(() => import("./pages/store/PrivacyPolicyPage"));
const TermsPage = lazy(() => import("./pages/store/TermsPage"));
const ReturnPolicyPage = lazy(() => import("./pages/store/ReturnPolicyPage"));

function LazyBoundary({ label, children }) {
  return <Suspense fallback={<LoadingScreen label={label} />}>{children}</Suspense>;
}

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="page-shell py-16">
          <div className="mx-auto max-w-lg rounded-[28px] border border-white/10 bg-white/5 p-6 text-center">
            <h1 className="text-xl font-semibold text-white">Something went wrong</h1>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              The page failed to load. Reload, or go back to the repair page.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-full bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600"
              >
                Reload
              </button>
              <a
                href="/"
                className="rounded-full border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                Repair home
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const redirect = (to) => <Navigate to={to} replace />;

export default function App() {
  return (
    <div className="relative isolate min-h-screen">
      <BrandingBackground />
      <div className="relative z-10">
        {Capacitor.isNativePlatform() ? (
          <Suspense fallback={null}>
            <NativeBackButtonHandler />
            <NativePushManager />
            <NativeAppUpdatePrompt />
            <NativeNetworkBanner />
          </Suspense>
        ) : null}
        <ErrorBoundary>
          <Routes>
            <Route element={<LazyBoundary label="Loading FixHub Isabela..."><StoreLayout /></LazyBoundary>}>
              <Route path="/" element={<LazyBoundary label="Loading repair page..."><HomePage /></LazyBoundary>} />
              <Route path="/book-repair" element={redirect("/?book=1")} />
              <Route path="/track-repair" element={<LazyBoundary label="Loading repair tracker..."><TrackRepairPage /></LazyBoundary>} />
              <Route path="/estimate" element={<LazyBoundary label="Loading estimate calculator..."><EstimatePage /></LazyBoundary>} />
              <Route path="/queue" element={<LazyBoundary label="Loading walk-in queue..."><QueuePage /></LazyBoundary>} />
              <Route path="/bidding" element={<LazyBoundary label="Loading bidding listings..."><BiddingPage /></LazyBoundary>} />
              <Route path="/bidding/:id" element={<LazyBoundary label="Loading bidding listing..."><BiddingDetailPage /></LazyBoundary>} />
              <Route path="/bidding-rules" element={<LazyBoundary label="Loading bidding rules..."><BiddingRulesPage /></LazyBoundary>} />
              <Route path="/contact" element={<LazyBoundary label="Loading contact page..."><ContactPage /></LazyBoundary>} />
              <Route path="/privacy-policy" element={<LazyBoundary label="Loading privacy policy..."><PrivacyPolicyPage /></LazyBoundary>} />
              <Route path="/terms" element={<LazyBoundary label="Loading terms..."><TermsPage /></LazyBoundary>} />
              <Route path="/auth" element={<LazyBoundary label="Loading sign in..."><AuthPage /></LazyBoundary>} />
              <Route path="/auth/reset-password" element={<LazyBoundary label="Loading reset password..."><ResetPasswordPage /></LazyBoundary>} />
              <Route path="/auth/facebook/callback" element={<LazyBoundary label="Completing Facebook sign in..."><FacebookAuthCallbackPage /></LazyBoundary>} />
              <Route path="/auth/google/callback" element={<LazyBoundary label="Completing Google sign in..."><GoogleAuthCallbackPage /></LazyBoundary>} />
              <Route
                path="/repairs"
                element={
                  <ProtectedRoute message="Please log in to see your repair bookings, or track a repair without an account.">
                    <LazyBoundary label="Loading repairs..."><RepairsPage /></LazyBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/messages"
                element={
                  <ProtectedRoute>
                    <LazyBoundary label="Loading messages..."><MessagesPage /></LazyBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/notifications"
                element={
                  <ProtectedRoute>
                    <LazyBoundary label="Loading notifications..."><NotificationsPage /></LazyBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/profile"
                element={
                  <ProtectedRoute>
                    <LazyBoundary label="Loading profile..."><ProfilePage /></LazyBoundary>
                  </ProtectedRoute>
                }
              />
              {/* Removed shop/seller URLs land on repair pages. */}
              <Route path="/track-order" element={redirect("/track-repair")} />
              <Route path="/product/:slug" element={redirect("/")} />
              <Route path="/cart" element={redirect("/")} />
              <Route path="/checkout" element={redirect("/")} />
              <Route path="/checkout/success/:orderReference" element={redirect("/track-repair")} />
              <Route path="/orders" element={redirect("/repairs")} />
              <Route path="/wishlist" element={redirect("/")} />
              <Route path="/installments" element={redirect("/")} />
              <Route path="/become-seller" element={redirect("/")} />
              <Route path="/seller/*" element={redirect("/repairs")} />
              <Route path="/shipping-policy" element={redirect("/contact")} />
              <Route path="/return-policy" element={<LazyBoundary label="Loading warranty and returns..."><ReturnPolicyPage /></LazyBoundary>} />
            </Route>

            <Route element={<LazyBoundary label="Loading download page..."><WebDownloadLayout /></LazyBoundary>}>
              <Route path="/download" element={<LazyBoundary label="Loading Android download..."><AndroidDownloadPage /></LazyBoundary>} />
            </Route>

            <Route
              element={
                <ProtectedRoute adminOnly>
                  <LazyBoundary label="Loading admin area..."><AdminLayout /></LazyBoundary>
                </ProtectedRoute>
              }
            >
              {/* Admin opens on repairs: list, status, customer contact. */}
              <Route path="/admin" element={<LazyBoundary label="Loading admin repairs..."><AdminRepairsPage /></LazyBoundary>} />
              <Route path="/admin/repairs" element={<LazyBoundary label="Loading admin repairs..."><AdminRepairsPage /></LazyBoundary>} />
              <Route path="/admin/messages" element={<LazyBoundary label="Loading admin messages..."><MessagesPage /></LazyBoundary>} />
              <Route path="/admin/customers" element={<LazyBoundary label="Loading customers..."><CustomersPage /></LazyBoundary>} />
              <Route path="/admin/activity-log" element={<LazyBoundary label="Loading activity log..."><ActivityLogPage /></LazyBoundary>} />
              <Route path="/admin/settings" element={<LazyBoundary label="Loading settings..."><SettingsPage /></LazyBoundary>} />
              <Route path="/admin/inventory" element={<LazyBoundary label="Loading inventory..."><AdminInventoryPage /></LazyBoundary>} />
              <Route path="/admin/queue" element={<LazyBoundary label="Loading walk-in queue..."><AdminQueuePage /></LazyBoundary>} />
              <Route path="/admin/estimate" element={<LazyBoundary label="Loading estimate rates..."><AdminEstimatePage /></LazyBoundary>} />
              <Route path="/admin/costing" element={<LazyBoundary label="Loading job costing..."><AdminCostingPage /></LazyBoundary>} />
              <Route path="/admin/backup" element={<LazyBoundary label="Loading CSV backup..."><AdminBackupPage /></LazyBoundary>} />
              <Route path="/admin/bidding" element={<LazyBoundary label="Loading admin bidding..."><AdminBiddingPage /></LazyBoundary>} />
              <Route path="/admin/growth" element={<LazyBoundary label="Loading growth workspace..."><DashboardPage /></LazyBoundary>} />
              <Route path="/admin/reports" element={redirect("/admin/costing")} />
              <Route path="/admin/products" element={redirect("/admin/repairs")} />
              <Route path="/admin/orders" element={redirect("/admin/repairs")} />
              <Route path="/admin/installments" element={redirect("/admin/repairs")} />
              <Route path="/admin/technicians" element={redirect("/admin/repairs")} />
              <Route path="/admin/dropshipping" element={redirect("/admin/repairs")} />
            </Route>

            <Route path="*" element={redirect("/")} />
          </Routes>
        </ErrorBoundary>
      </div>
    </div>
  );
}
