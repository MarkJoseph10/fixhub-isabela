import RepairWorkspacePage from "../shared/RepairWorkspacePage";

// Admin repairs IA (Dec 31, 2026; archives Jan 1, 2027): Pending,
// Completed archive, and Cancelled archive are separate list pages,
// then one detail page per job split into tab routes.
export default function AdminRepairsPage({ view = "list", tab = "overview", listView = "pending" }) {
  return <RepairWorkspacePage mode="admin" adminView={view} detailTab={tab} listView={listView} />;
}
