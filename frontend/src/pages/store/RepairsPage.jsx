import { Navigate } from "react-router-dom";
import RepairWorkspacePage from "../shared/RepairWorkspacePage";
import { useAuth } from "../../context/AuthContext";

export default function RepairsPage({ listView = "pending" }) {
  const { isAdmin } = useAuth();

  if (isAdmin) {
    return <Navigate to={listView === "pending" ? "/admin/repairs" : `/admin/repairs/${listView}`} replace />;
  }

  return <RepairWorkspacePage mode="customer" listView={listView} />;
}
