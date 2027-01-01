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
const WebUpdateBanner = lazy(() => import("./components/layout/WebUpdateBanner"));
import ProtectedRoute from "./routes/ProtectedRoute";
import BrandingBackground from "./components/layout/BrandingBackground";

// Phase 2 (Dec 30, 2026): FixHub Isabela is a solo repair shop, plus
// long-term bidding for tested units (MJ go Dec 30, 2026).
// Marketplace, seller, dropshipping, and installment pages are not routed
// anymore; their old URLs redirect to the repair pages so saved links and
// old app builds land somewhere useful instead of a blank screen. The page
// components stay on disk for now (see docs/phase2-repair-only.md).
const AdminLayout = lazy(() => import("./layouts/AdminLayout"));
const TechnicianLayout = lazy(() => import("./layouts/TechnicianLayout"));
const StoreLayout = lazy(() => import("./layouts/StoreLayout"));
const WebDownloadLayout = lazy(() => import("./layouts/WebDownloadLayout"));
const AdminRepairsPage = lazy(() => import("./pages/admin/AdminRepairsPage"));
const CustomersPage = lazy(() => import("./pages/admin/CustomersPage"));
const AdminUsersPage = lazy(() => import("./pages/admin/AdminUsersPage"));
const ActivityLogPage = lazy(() => import("./pages/admin/ActivityLogPage"));
const SettingsPage = lazy(() => import("./pages/admin/SettingsPage"));
const AdminInventoryPage = lazy(() => import("./pages/admin/AdminInventoryPage"));
const AdminQueuePage = lazy(() => import("./pages/admin/AdminQueuePage"));
const AdminEstimatePage = lazy(() => import("./pages/admin/AdminEstimatePage"));
const AdminCostingPage = lazy(() => import("./pages/admin/AdminCostingPage"));
const AdminBackupPage = lazy(() => import("./pages/admin/AdminBackupPage"));
const AdminBiddingPage = lazy(() => import("./pages/admin/AdminBiddingPage"));
const DashboardPage = lazy(() => import("./pages/admin/DashboardPage"));
const AdminHomePage = lazy(() => import("./pages/admin/AdminHomePage"));
const AdminTechniciansPage = lazy(() => import("./pages/admin/AdminTechniciansPage"));
const TechnicianDashboardPage = lazy(() => import("./pages/technician/TechnicianPages").then((m) => ({ default: m.TechnicianDashboardPage })));
const TechnicianJobPage = lazy(() => import("./pages/technician/TechnicianPages").then((m) => ({ default: m.TechnicianJobPage })));
const TechnicianEarningsPage = lazy(() => import("./pages/technician/TechnicianPages").then((m) => ({ default: m.TechnicianEarningsPage })));
const TechnicianProfilePage = lazy(() => import("./pages/technician/TechnicianPages").then((m) => ({ default: m.TechnicianProfilePage })));
const TechnicianInvitePage = lazy(() => import("./pages/technician/TechnicianPages").then((m) => ({ default: m.TechnicianInvitePage })));
const AuthPage = lazy(() => import("./pages/store/AuthPage"));
const FacebookAuthCallbackPage = lazy(() => import("./pages/store/FacebookAuthCallbackPage"));
const GoogleAuthCallbackPage = lazy(() => import("./pages/store/GoogleAuthCallbackPage"));
const ContactPage = lazy(() => import("./pages/store/ContactPage"));
const GuestContactThreadPage = lazy(() => import("./pages/store/GuestContactThreadPage"));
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
    <div className="relative isolate min-h-[100dvh]">
      <BrandingBackground />
      <div className="relative z-10">
        {Capacitor.isNativePlatform() ? (
          <Suspense fallback={null}>
            <NativeBackButtonHandler />
            <NativePushManager />
            <NativeAppUpdatePrompt />
            <NativeNetworkBanner />
          </Suspense>
        ) : (
          <Suspense fallback={null}>
            <WebUpdateBanner />
            <NativeAppUpdatePrompt />
          </Suspense>
        )}
        <ErrorBoundary>
          <Routes>
            {/* Chat thread = its own full-screen page (MJ Jan 1, 2027):
                outside the store/admin layouts so no title card, navbar,
                sidebar, or bottom nav eats space. The inbox routes stay
                inside their layouts below; old ?conversation=<id> links
                redirect here from MessagesPage. */}
            <Route
              path="/messages/:conversationId"
              element={
                <ProtectedRoute>
                  <LazyBoundary label="Loading chat..."><MessagesPage /></LazyBoundary>
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/messages/:conversationId"
              element={
                <ProtectedRoute adminOnly>
                  <LazyBoundary label="Loading chat..."><MessagesPage /></LazyBoundary>
                </ProtectedRoute>
              }
            />
            <Route
              path="/technician/messages/:conversationId"
              element={
                <ProtectedRoute technicianOnly>
                  <div className="fx-clean-scope"><LazyBoundary label="Loading chat..."><MessagesPage /></LazyBoundary></div>
                </ProtectedRoute>
              }
            />
            <Route path="/technician-invite" element={<LazyBoundary label="Loading technician invite..."><TechnicianInvitePage /></LazyBoundary>} />
            <Route
              element={
                <ProtectedRoute technicianOnly>
                  <LazyBoundary label="Loading technician area..."><TechnicianLayout /></LazyBoundary>
                </ProtectedRoute>
              }
            >
              <Route path="/technician" element={<LazyBoundary label="Loading my jobs..."><TechnicianDashboardPage /></LazyBoundary>} />
              <Route path="/technician/jobs/:id" element={<LazyBoundary label="Loading assigned job..."><TechnicianJobPage /></LazyBoundary>} />
              <Route path="/technician/messages" element={<LazyBoundary label="Loading messages..."><MessagesPage /></LazyBoundary>} />
              <Route path="/technician/earnings" element={<LazyBoundary label="Loading earnings..."><TechnicianEarningsPage /></LazyBoundary>} />
              <Route path="/technician/profile" element={<LazyBoundary label="Loading profile..."><TechnicianProfilePage /></LazyBoundary>} />
            </Route>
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
              <Route path="/contact/thread" element={<LazyBoundary label="Loading your conversation..."><GuestContactThreadPage /></LazyBoundary>} />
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
                    <LazyBoundary label="Loading pending bookings..."><RepairsPage listView="pending" /></LazyBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/repairs/completed"
                element={
                  <ProtectedRoute message="Please log in to see your completed repairs.">
                    <LazyBoundary label="Loading completed archive..."><RepairsPage listView="completed" /></LazyBoundary>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/repairs/cancelled"
                element={
                  <ProtectedRoute message="Please log in to see your cancelled repairs.">
                    <LazyBoundary label="Loading cancelled archive..."><RepairsPage listView="cancelled" /></LazyBoundary>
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
              {/* Admin IA (Dec 31, 2026): short home, then one clean page
                  per job. Every main button is its own route. */}
              <Route path="/admin" element={<LazyBoundary label="Loading admin home..."><AdminHomePage /></LazyBoundary>} />
              <Route path="/admin/repairs" element={<LazyBoundary label="Loading pending bookings..."><AdminRepairsPage view="list" listView="pending" /></LazyBoundary>} />
              <Route path="/admin/repairs/completed" element={<LazyBoundary label="Loading completed archive..."><AdminRepairsPage view="list" listView="completed" /></LazyBoundary>} />
              <Route path="/admin/repairs/cancelled" element={<LazyBoundary label="Loading cancelled archive..."><AdminRepairsPage view="list" listView="cancelled" /></LazyBoundary>} />
              <Route path="/admin/repairs/:id" element={<LazyBoundary label="Loading repair job..."><AdminRepairsPage view="detail" tab="overview" /></LazyBoundary>} />
              <Route path="/admin/repairs/:id/overview" element={<LazyBoundary label="Loading repair overview..."><AdminRepairsPage view="detail" tab="overview" /></LazyBoundary>} />
              <Route path="/admin/repairs/:id/customer" element={<LazyBoundary label="Loading customer and unit..."><AdminRepairsPage view="detail" tab="customer" /></LazyBoundary>} />
              <Route path="/admin/repairs/:id/diagnosis" element={<LazyBoundary label="Loading diagnosis and parts..."><AdminRepairsPage view="detail" tab="diagnosis" /></LazyBoundary>} />
              <Route path="/admin/repairs/:id/payment" element={<LazyBoundary label="Loading payment and costing..."><AdminRepairsPage view="detail" tab="payment" /></LazyBoundary>} />
              <Route path="/admin/repairs/:id/warranty" element={<LazyBoundary label="Loading warranty and photos..."><AdminRepairsPage view="detail" tab="warranty" /></LazyBoundary>} />
              <Route path="/admin/repairs/:id/messages" element={<LazyBoundary label="Loading repair messages..."><AdminRepairsPage view="detail" tab="messages" /></LazyBoundary>} />
              <Route path="/admin/repairs/:id/history" element={<LazyBoundary label="Loading repair history..."><AdminRepairsPage view="detail" tab="history" /></LazyBoundary>} />
              <Route path="/admin/messages" element={<LazyBoundary label="Loading admin messages..."><MessagesPage /></LazyBoundary>} />
              <Route path="/admin/users" element={<LazyBoundary label="Loading users..."><AdminUsersPage /></LazyBoundary>} />
              <Route path="/admin/customers" element={<LazyBoundary label="Loading customers..."><CustomersPage view="list" /></LazyBoundary>} />
              <Route path="/admin/customers/history" element={<LazyBoundary label="Loading customer history..."><CustomersPage view="history" /></LazyBoundary>} />
              <Route path="/admin/activity-log" element={<LazyBoundary label="Loading activity log..."><ActivityLogPage /></LazyBoundary>} />
              <Route path="/admin/settings" element={<LazyBoundary label="Loading settings..."><SettingsPage section="menu" /></LazyBoundary>} />
              <Route path="/admin/settings/shop" element={<LazyBoundary label="Loading shop settings..."><SettingsPage section="shop" /></LazyBoundary>} />
              <Route path="/admin/settings/payment" element={<LazyBoundary label="Loading payment settings..."><SettingsPage section="payment" /></LazyBoundary>} />
              <Route path="/admin/settings/warranty" element={<LazyBoundary label="Loading warranty settings..."><SettingsPage section="warranty" /></LazyBoundary>} />
              <Route path="/admin/settings/app" element={<LazyBoundary label="Loading app settings..."><SettingsPage section="app" /></LazyBoundary>} />
              <Route path="/admin/inventory" element={<LazyBoundary label="Loading inventory..."><AdminInventoryPage view="list" /></LazyBoundary>} />
              <Route path="/admin/inventory/new" element={<LazyBoundary label="Loading add part..."><AdminInventoryPage view="new" /></LazyBoundary>} />
              <Route path="/admin/inventory/:id/edit" element={<LazyBoundary label="Loading edit part..."><AdminInventoryPage view="edit" /></LazyBoundary>} />
              <Route path="/admin/queue" element={<LazyBoundary label="Loading walk-in queue..."><AdminQueuePage view="list" /></LazyBoundary>} />
              <Route path="/admin/queue/new" element={<LazyBoundary label="Loading new walk-in..."><AdminQueuePage view="new" /></LazyBoundary>} />
              <Route path="/admin/estimate" element={<LazyBoundary label="Loading estimate rates..."><AdminEstimatePage view="list" /></LazyBoundary>} />
              <Route path="/admin/estimate/new" element={<LazyBoundary label="Loading add rate..."><AdminEstimatePage view="new" /></LazyBoundary>} />
              <Route path="/admin/estimate/:id/edit" element={<LazyBoundary label="Loading edit rate..."><AdminEstimatePage view="edit" /></LazyBoundary>} />
              <Route path="/admin/costing" element={<LazyBoundary label="Loading costing summary..."><AdminCostingPage view="summary" /></LazyBoundary>} />
              <Route path="/admin/costing/repairs" element={<LazyBoundary label="Loading costing per repair..."><AdminCostingPage view="repairs" /></LazyBoundary>} />
              <Route path="/admin/costing/warranty" element={<LazyBoundary label="Loading warranty list..."><AdminCostingPage view="warranty" /></LazyBoundary>} />
              <Route path="/admin/backup" element={<LazyBoundary label="Loading backup export..."><AdminBackupPage view="export" /></LazyBoundary>} />
              <Route path="/admin/backup/restore" element={<LazyBoundary label="Loading backup restore..."><AdminBackupPage view="restore" /></LazyBoundary>} />
              <Route path="/admin/bidding" element={<LazyBoundary label="Loading bidding listings..."><AdminBiddingPage view="list" /></LazyBoundary>} />
              <Route path="/admin/bidding/new" element={<LazyBoundary label="Loading new listing..."><AdminBiddingPage view="new" /></LazyBoundary>} />
              <Route path="/admin/bidding/bans" element={<LazyBoundary label="Loading banned bidders..."><AdminBiddingPage view="bans" /></LazyBoundary>} />
              <Route path="/admin/bidding/:id" element={<LazyBoundary label="Loading listing detail..."><AdminBiddingPage view="detail" /></LazyBoundary>} />
              <Route path="/admin/bidding/:id/edit" element={<LazyBoundary label="Loading edit listing..."><AdminBiddingPage view="edit" /></LazyBoundary>} />
              <Route path="/admin/growth" element={<LazyBoundary label="Loading growth captions..."><DashboardPage view="captions" /></LazyBoundary>} />
              <Route path="/admin/growth/links" element={<LazyBoundary label="Loading share links..."><DashboardPage view="links" /></LazyBoundary>} />
              <Route path="/admin/growth/checklist" element={<LazyBoundary label="Loading growth checklist..."><DashboardPage view="checklist" /></LazyBoundary>} />
              <Route path="/admin/reports" element={redirect("/admin/costing")} />
              <Route path="/admin/products" element={redirect("/admin/repairs")} />
              <Route path="/admin/orders" element={redirect("/admin/repairs")} />
              <Route path="/admin/installments" element={redirect("/admin/repairs")} />
              <Route path="/admin/technicians" element={<LazyBoundary label="Loading technicians..."><AdminTechniciansPage /></LazyBoundary>} />
              <Route path="/admin/dropshipping" element={redirect("/admin/repairs")} />
            </Route>

            <Route path="*" element={redirect("/")} />
          </Routes>
        </ErrorBoundary>
      </div>
    </div>
  );
}
