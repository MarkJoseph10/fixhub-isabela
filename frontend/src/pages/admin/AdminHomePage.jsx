import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Archive,
  Ban,
  Boxes,
  Calculator,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Download,
  Gavel,
  LoaderCircle,
  Megaphone,
  MessageSquare,
  Phone,
  Settings2,
  Ticket,
  TrendingUp,
  Users,
  Wrench
} from "lucide-react";
import api from "../../api/client";
import { useChat } from "../../context/ChatContext";
import { useNotifications } from "../../context/NotificationContext";
import { fetchRepairRequests } from "../../services/repairService";
import { peso } from "../../utils/commerce";
import { getRepairTitle } from "../../utils/repairs";
import ConfirmSheet from "../../components/repair/ConfirmSheet";

// Admin dashboard: new bookings first (Accept asks first on a short
// confirm sheet, then opens Step 2 Who will fix it? — no silent
// one-tap shortcut), Details / Message / Call stay, then counts, then
// the page groups with secondary groups minimized.
const GROUPS = [
  {
    title: "Work today",
    items: [
      { to: "/admin/repairs", label: "Pending", caption: "New to ready for pickup", icon: Wrench },
      { to: "/admin/queue", label: "Walk-in queue", caption: "Issue and serve numbers", icon: Ticket },
      { to: "/admin/bidding", label: "Bidding", caption: "Listings, bids, winner", icon: Gavel },
      { to: "/admin/messages", label: "Messages", caption: "Customer repair chats", icon: MessageSquare },
      { to: "/admin/technicians", label: "Technicians", caption: "Assign jobs, approval, payout", icon: Wrench },
      { to: "/admin/users", label: "Users", caption: "New and active users", icon: Users },
      { to: "/admin/customers", label: "Customers", caption: "List and phone history", icon: Users }
    ]
  },
  {
    title: "Archives",
    minimized: true,
    items: [
      { to: "/admin/repairs/completed", label: "Completed archive", caption: "Finished jobs, read-only", icon: Archive },
      { to: "/admin/repairs/cancelled", label: "Cancelled archive", caption: "Cancelled jobs, read-only", icon: Ban }
    ]
  },
  {
    title: "Money and stock",
    minimized: true,
    items: [
      { to: "/admin/inventory", label: "Inventory", caption: "Parts, stock, cost", icon: Boxes },
      { to: "/admin/estimate", label: "Estimate rates", caption: "Price ranges you set", icon: Calculator },
      { to: "/admin/costing", label: "Costing / profit", caption: "Profit per job and totals", icon: TrendingUp },
      { to: "/admin/backup", label: "Backup", caption: "Export or restore records", icon: Download }
    ]
  },
  {
    title: "Shop",
    minimized: true,
    items: [
      { to: "/admin/growth", label: "Growth / FB posts", caption: "Captions and share links", icon: Megaphone },
      { to: "/admin/activity-log", label: "Activity log", caption: "What changed and when", icon: Clock3 },
      { to: "/admin/settings", label: "Settings", caption: "Shop, payment, warranty, app", icon: Settings2 }
    ]
  }
];

const OPEN_STATUSES = new Set(["pending", "reviewing", "quoted", "approved", "scheduled", "in_progress", "waiting_parts", "ready_for_pickup", "for_approval"]);

export default function AdminHomePage() {
  const navigate = useNavigate();
  const { unreadChatCount } = useChat();
  const { unreadCount } = useNotifications();
  const [counts, setCounts] = useState(null);
  const [newBookings, setNewBookings] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [acceptingId, setAcceptingId] = useState("");
  const [acceptTarget, setAcceptTarget] = useState(null);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [openGroups, setOpenGroups] = useState(() => new Set(["Work today"]));

  const loadDashboard = useCallback(async () => {
    const [repairsRes, queueRes, biddingRes, inventoryRes, costingRes, activityRes, usersRes] =
      await Promise.allSettled([
        fetchRepairRequests("admin", { limit: 100 }),
        api.get("/repairs/admin/queue"),
        api.get("/auctions/admin"),
        api.get("/repairs/admin/inventory"),
        api.get("/repairs/admin/costing-summary"),
        api.get("/activity-logs", { params: { page: 1, limit: 5 } }),
        api.get("/users/admin/overview", { params: { limit: 1 } })
      ]);
    const repairs = repairsRes.status === "fulfilled" ? repairsRes.value.repairRequests || [] : [];
    const queueEntries = queueRes.status === "fulfilled" ? queueRes.value.data.entries || [] : [];
    const biddingStats = biddingRes.status === "fulfilled" ? biddingRes.value.data.stats : null;
    setCounts({
      openRepairs: repairs.filter((r) => OPEN_STATUSES.has(r.status)).length,
      readyPickup: repairs.filter((r) => r.status === "ready_for_pickup").length,
      completedArchive: repairs.filter((r) => r.status === "completed").length,
      cancelledArchive: repairs.filter((r) => ["cancelled", "rejected"].includes(r.status)).length,
      waitingQueue: queueEntries.filter((e) => e.status === "waiting").length,
      liveListings: (biddingStats?.byStatus?.live || 0) + (biddingStats?.byStatus?.ending_soon || 0),
      lowStock: inventoryRes.status === "fulfilled" ? inventoryRes.value.data.lowStockCount || 0 : 0,
      profitToday: costingRes.status === "fulfilled" ? costingRes.value.data.summary?.today?.profit || 0 : 0,
      activeUsersToday: usersRes.status === "fulfilled" ? usersRes.value.data.stats?.activeToday : undefined,
      newUsersToday: usersRes.status === "fulfilled" ? usersRes.value.data.stats?.newToday || 0 : 0,
      totalUsers: usersRes.status === "fulfilled" ? usersRes.value.data.stats?.totalUsers : undefined
    });
    const pending = repairs.filter((r) => r.status === "pending");
    setPendingTotal(pending.length);
    setNewBookings(pending.slice(0, 3));
    if (activityRes.status === "fulfilled") {
      setRecentActivity(activityRes.value.data.logs || activityRes.value.data.activityLogs || []);
    }
    if ([repairsRes, queueRes, biddingRes, inventoryRes, costingRes].every((r) => r.status === "rejected")) {
      setLoadError("Counts could not load. The pages below still work; tap one to open it.");
    }
  }, []);

  useEffect(() => {
    loadDashboard().catch(() => {});
    const interval = window.setInterval(() => {
      if (!document.hidden) loadDashboard().catch(() => {});
    }, 30000);
    return () => window.clearInterval(interval);
  }, [loadDashboard]);

  async function acceptBooking(repair) {
    setAcceptingId(repair._id);
    setActionMessage("");
    try {
      // One request: backend confirms the booking in the same save.
      await api.patch(`/repairs/${repair._id}/status`, {
        status: "reviewing",
        note: "Booking accepted. Unit will be checked first.",
        summary: "Admin accepted the booking from the dashboard. Assign is next.",
        confirmIrreversible: true
      });
      setAcceptTarget(null);
      // Straight to the next step page: Who will fix it?
      navigate(`/admin/repairs/${repair._id}/overview`);
    } catch (requestError) {
      setAcceptTarget(null);
      setActionMessage(
        requestError.response?.data?.message || "Booking could not be accepted. Open the repair and try again."
      );
      await loadDashboard();
    } finally {
      setAcceptingId("");
    }
  }

  const tiles = [
    { to: "/admin/repairs", label: "New bookings", value: pendingTotal, alert: pendingTotal > 0 },
    { to: "/admin/messages", label: "Unread chats", value: unreadChatCount, alert: unreadChatCount > 0 },
    { to: "/admin/repairs", label: "Pending / active", value: counts?.openRepairs },
    { to: "/admin/repairs", label: "Ready for pickup", value: counts?.readyPickup },
    { to: "/admin/queue", label: "Waiting in queue", value: counts?.waitingQueue },
    { to: "/costing", label: "Profit today", value: counts ? peso(counts.profitToday) : undefined, toOverride: "/admin/costing" },
    {
      to: "/admin/users",
      label: "Active users today",
      value: counts?.activeUsersToday,
      alert: (counts?.newUsersToday || 0) > 0,
      caption: counts?.totalUsers !== undefined ? `${counts.newUsersToday} new today · ${counts.totalUsers} total users` : ""
    }
  ];

  function toggleGroup(title) {
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    });
  }

  return (
    <div className="space-y-5 pb-4">
      <div>
        <p className="fx-eyebrow">Admin dashboard</p>
        <h1 className="mt-2 text-3xl font-black tracking-tight">What needs doing?</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">
          New bookings and unread chats first. Tap Accept, check, confirm. One step at a time.
        </p>
      </div>

      {loadError ? (
        <p role="alert" className="rounded-2xl border border-amber-300/25 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          {loadError}
        </p>
      ) : null}
      {actionMessage ? (
        <p role="status" className="rounded-2xl border border-emerald-300/25 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">
          {actionMessage}
        </p>
      ) : null}

      {newBookings.length ? (
        <section aria-label="New bookings" className="space-y-3">
          <h2 className="fx-eyebrow">New bookings ({pendingTotal})</h2>
          {newBookings.map((repair) => (
            <article key={repair._id} className="fx-card rounded-[24px] border-emerald-300/25 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-bold text-white">{getRepairTitle(repair)}</p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {repair.requestNumber} • {repair.customerName || repair.customer?.name || "Customer"}
                    {repair.attachments?.reportedIssue?.length
                      ? ` • ${repair.attachments.reportedIssue.length} picture(s)`
                      : ""}
                  </p>
                  <p className="mt-1.5 line-clamp-2 text-sm text-slate-300">{repair.issueDescription}</p>
                </div>
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-emerald-100">
                  New
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={acceptingId === repair._id}
                  onClick={() => setAcceptTarget(repair)}
                  className="inline-flex min-h-[52px] flex-[1.25] items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-500 px-3 py-3 text-[13px] font-bold text-white disabled:opacity-60"
                >
                  {acceptingId === repair._id ? <LoaderCircle size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  Accept booking
                </button>
                <Link
                  to={`/admin/repairs/${repair._id}/customer`}
                  className="inline-flex min-h-[52px] flex-1 items-center justify-center whitespace-nowrap rounded-full bg-brand-500 px-3 py-3 text-[13px] font-semibold text-white"
                >
                  View details
                </Link>
                <Link
                  to={`/admin/repairs/${repair._id}/messages`}
                  aria-label="Message customer"
                  className="inline-flex min-h-[52px] items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-white"
                >
                  <MessageSquare size={15} /> Message
                </Link>
                {repair.contactNumber ? (
                  <a
                    href={`tel:${String(repair.contactNumber).replace(/[^+\d]/g, "")}`}
                    aria-label={`Call ${repair.contactNumber}`}
                    className="inline-flex min-h-[52px] items-center justify-center gap-1.5 rounded-full border border-emerald-300/25 bg-emerald-400/10 px-4 py-3 text-sm font-semibold text-emerald-100"
                  >
                    <Phone size={17} /> Call
                  </a>
                ) : null}
              </div>
            </article>
          ))}
          {pendingTotal > newBookings.length ? (
            <Link
              to="/admin/repairs"
              className="flex min-h-[52px] items-center justify-center rounded-full border border-white/15 bg-white/5 px-4 py-3 text-sm font-semibold text-white"
            >
              See all {pendingTotal} new bookings
            </Link>
          ) : null}
        </section>
      ) : null}

      <ConfirmSheet
        open={Boolean(acceptTarget)}
        title="Accept booking?"
        summary={acceptTarget ? (
          <p>
            Accept {getRepairTitle(acceptTarget)} from {acceptTarget.customerName || acceptTarget.customer?.name || "customer"}?
            Next: Who will fix it?
          </p>
        ) : null}
        confirmLabel="Accept booking"
        busy={Boolean(acceptTarget && acceptingId === acceptTarget._id)}
        onBack={() => setAcceptTarget(null)}
        onConfirm={() => acceptTarget && acceptBooking(acceptTarget)}
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3" aria-label="Today at a glance">
        {tiles.map((tile) => (
          <Link
            key={tile.label}
            to={tile.toOverride || tile.to}
            className={`fx-card rounded-[24px] p-4 transition hover:bg-white/10 ${tile.alert ? "border-brand-400/40" : ""}`}
          >
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">{tile.label}</p>
            <p className="mt-2 flex items-center gap-2 text-3xl font-black text-white">
              {tile.value ?? "…"}
              {tile.alert ? <span className="fx-nav-badge">!</span> : null}
            </p>
            {tile.caption ? <p className="mt-1 text-xs text-slate-400">{tile.caption}</p> : null}
          </Link>
        ))}
      </section>

      <details className="fx-more fx-card rounded-[24px] px-4 py-2">
        <summary className="flex min-h-[44px] items-center justify-between gap-2 text-sm font-semibold text-white">
          <span>
            Archives
            <span className="ml-2 text-xs font-normal text-slate-400">
              Completed {counts?.completedArchive ?? "…"} · Cancelled {counts?.cancelledArchive ?? "…"}
            </span>
          </span>
          <ChevronDown size={16} className="fx-more-chevron text-slate-400" />
        </summary>
        <div className="grid grid-cols-2 gap-3 pb-3 pt-1">
          <Link to="/admin/repairs/completed" className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white">
            <Archive size={15} /> Completed archive
          </Link>
          <Link to="/admin/repairs/cancelled" className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white">
            <Ban size={15} /> Cancelled archive
          </Link>
        </div>
      </details>

      {unreadCount ? (
        <Link
          to="/notifications"
          className="flex min-h-[52px] items-center justify-between gap-3 rounded-[22px] border border-brand-400/30 bg-brand-500/10 px-4 py-3 text-sm font-semibold text-white"
        >
          <span>{unreadCount} unread alert{unreadCount === 1 ? "" : "s"}</span>
          <span className="fx-nav-badge">{unreadCount > 9 ? "9+" : unreadCount}</span>
        </Link>
      ) : null}

      {GROUPS.map((group) => {
        const open = openGroups.has(group.title);
        return (
          <section key={group.title} aria-label={group.title}>
            <button
              type="button"
              onClick={() => toggleGroup(group.title)}
              aria-expanded={open}
              className="mb-2 flex min-h-[44px] w-full items-center justify-between gap-2 px-1 text-left"
            >
              <span className="fx-eyebrow">{group.title}</span>
              <ChevronDown
                size={16}
                className={`text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
              />
            </button>
            {open ? (
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
                {group.items.map(({ to, label, caption, icon: Icon }) => (
                  <Link
                    key={to}
                    to={to}
                    className="fx-card fx-admin-tile flex min-h-[64px] items-center gap-3 rounded-[24px] p-3 transition hover:bg-white/10 sm:min-h-[76px] sm:gap-4 sm:p-4"
                  >
                    <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-brand-500/15 text-white">
                      <Icon size={20} />
                      {label === "Messages" && unreadChatCount ? (
                        <span className="fx-icon-badge">{unreadChatCount > 9 ? "9+" : unreadChatCount}</span>
                      ) : null}
                    </span>
                    <span className="min-w-0">
                      <span className="fx-admin-tile-label block font-bold text-white">{label}</span>
                      <span className="mt-0.5 hidden text-sm text-slate-400 sm:block">{caption}</span>
                    </span>
                  </Link>
                ))}
              </div>
            ) : null}
          </section>
        );
      })}

      {recentActivity.length ? (
        <details className="fx-more fx-card rounded-[24px] px-4 py-2">
          <summary className="text-sm text-white">
            Recent activity
            <ChevronDown size={16} className="fx-more-chevron text-slate-400" />
          </summary>
          <ul className="space-y-2 pb-3 pt-1">
            {recentActivity.slice(0, 5).map((log) => (
              <li key={log._id || log.id} className="text-sm text-slate-300">
                <span className="font-semibold text-white">{log.title || log.action || "Update"}</span>
                {log.message ? <span className="text-slate-400"> — {log.message}</span> : null}
              </li>
            ))}
          </ul>
          <Link to="/admin/activity-log" className="mb-3 inline-flex min-h-[44px] items-center text-sm font-semibold text-brand-200 underline underline-offset-4">
            Open activity log
          </Link>
        </details>
      ) : null}
    </div>
  );
}
