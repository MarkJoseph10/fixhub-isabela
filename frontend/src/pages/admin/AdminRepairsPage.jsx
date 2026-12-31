import RepairWorkspacePage from "../shared/RepairWorkspacePage";

// Admin repairs IA (Dec 31, 2026): list page, then one detail page per
// job split into tab routes so each job task has its own clean page.
export default function AdminRepairsPage({ view = "list", tab = "overview" }) {
  return <RepairWorkspacePage mode="admin" adminView={view} detailTab={tab} />;
}
