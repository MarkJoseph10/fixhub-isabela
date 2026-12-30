import { Navigate } from "react-router-dom";
import RepairWorkspacePage from "../shared/RepairWorkspacePage";
import { useAuth } from "../../context/AuthContext";

export default function RepairsPage() {
  const { isAdmin } = useAuth();

  if (isAdmin) {
    return <Navigate to="/admin/repairs" replace />;
  }

  return <RepairWorkspacePage mode="customer" />;
}
