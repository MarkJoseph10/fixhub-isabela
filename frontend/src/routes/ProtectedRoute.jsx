import { Navigate, useLocation } from "react-router-dom";
import LoadingScreen from "../components/common/LoadingScreen";
import { useAuth } from "../context/AuthContext";

export default function ProtectedRoute({ children, adminOnly = false, technicianOnly = false, sellerOnly = false, sellerAccountOnly = false, redirectTo = "/auth", message = "" }) {
  const { loading, isAuthenticated, isAdmin, isTechnician, isSeller, isSellerAccount, sessionCheckFailed, refreshUser } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingScreen label="Checking your session..." />;
  }

  if (!isAuthenticated && sessionCheckFailed) {
    return (
      <div className="page-shell py-16">
        <div className="fx-card mx-auto max-w-lg rounded-[28px] p-6 text-center">
          <h1 className="text-xl font-bold">Still checking your session</h1>
          <p className="fx-dim mt-2 text-sm leading-6">
            The server may be waking up, so your saved sign-in was not cleared. Try again in a moment.
          </p>
          <button type="button" onClick={() => refreshUser().catch(() => {})} className="fx-btn-primary mt-5">
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to={redirectTo} replace state={{ from: `${location.pathname}${location.search}`, message }} />;
  }

  if (adminOnly && !isAdmin) {
    return <Navigate to={isTechnician ? "/technician" : "/"} replace state={{ message: "Admin access only." }} />;
  }

  if (technicianOnly && !isTechnician) {
    return <Navigate to={isAdmin ? "/admin" : "/"} replace state={{ message: "Technician access only." }} />;
  }

  if (sellerOnly && !isSeller) {
    return <Navigate to="/" replace state={{ message: "Seller access only." }} />;
  }

  if (sellerAccountOnly && !isSellerAccount) {
    return <Navigate to="/" replace state={{ message: "Seller access only." }} />;
  }

  return children;
}
