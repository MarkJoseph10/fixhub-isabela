/** @type {import('tailwindcss').Config} */
export default {
  // Only routed/reachable code is scanned. The unrouted marketplace/seller
  // pages stay on disk (docs/phase2-repair-only.md) but their utility
  // classes no longer inflate the shipped CSS.
  content: [
    "./index.html",
    "./src/*.{js,jsx}",
    "./src/api/**/*.{js,jsx}",
    "./src/components/common/{ChatMessageAttachments,ChatPendingAttachments,FixHubLogo,InfoPageShell,LoadingScreen,PasswordInput}.jsx",
    "./src/components/layout/{AdminSidebar,BrandingBackground,Footer,MobileBottomNav,NativeAppHeader,NativeAppUpdatePrompt,NativeBackButtonHandler,NativeNetworkBanner,NativePushManager,Navbar,NotificationBell,ThemePicker}.jsx",
    "./src/components/repair/**/*.{js,jsx}",
    "./src/components/admin/**/*.{js,jsx}",
    "./src/components/auction/**/*.{js,jsx}",
    "./src/context/{AuthContext,ChatContext,NetworkContext,NotificationContext,StoreSettingsContext,ThemeContext}.jsx",
    "./src/layouts/{AdminLayout,StoreLayout,WebDownloadLayout,TechnicianLayout}.jsx",
    "./src/pages/admin/{ActivityLogPage,AdminBackupPage,AdminCostingPage,AdminEstimatePage,AdminInventoryPage,AdminBiddingPage,AdminQueuePage,AdminRepairsPage,CustomersPage,SettingsPage,DashboardPage,AdminHomePage,AdminTechniciansPage}.jsx",
    "./src/pages/shared/**/*.{js,jsx}",
    "./src/pages/technician/**/*.{js,jsx}",
    "./src/components/technician/**/*.{js,jsx}",
    "./src/pages/store/{AuthPage,BiddingDetailPage,BiddingPage,BiddingRulesPage,ContactPage,EstimatePage,FacebookAuthCallbackPage,GoogleAuthCallbackPage,HomePage,NotificationsPage,PrivacyPolicyPage,ProfilePage,QueuePage,RepairsPage,ResetPasswordPage,TermsPage,TrackRepairPage}.jsx",
    "./src/pages/web/**/*.{js,jsx}",
    "./src/routes/**/*.{js,jsx}",
    "./src/services/{authService,profileService,realtimeClient,repairService,technicianService}.js",
    "./src/theme/**/*.{js,jsx}",
    "./src/utils/**/*.{js,jsx}",
    "!./src/utils/{installments,nativeShare,orders,receipt,recentlyViewed}.js"
  ],
  theme: {
    extend: {
      boxShadow: {
        ambient: "0 24px 70px rgba(15, 23, 42, 0.18)"
      },
      colors: {
        brand: {
          50: "#eef4ff",
          500: "#2763ff",
          600: "#1f54dd",
          700: "#1a46b4"
        }
      },
      backgroundImage: {
        mesh:
          "radial-gradient(circle at top left, rgba(39,99,255,0.2), transparent 28%), radial-gradient(circle at bottom right, rgba(251,146,60,0.16), transparent 24%)"
      }
    }
  },
  plugins: []
};

