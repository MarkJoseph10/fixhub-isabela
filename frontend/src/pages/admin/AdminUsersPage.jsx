import { useCallback, useEffect, useState } from "react";
import { LoaderCircle, Search, Users } from "lucide-react";
import api from "../../api/client";
import { apiErrorMessage } from "../../utils/apiError";
import AdminPageNav from "../../components/admin/AdminPageNav";

// Admin Users (MJ Jan 1, 2027): new users first, how many are active.
// Active = last login/activity. Contact details arrive masked from
// the server; no passwords, tokens, money, or private logs here.
const FILTERS = [
  ["all", "All"],
  ["new", "New"],
  ["active", "Active"],
  ["inactive", "Inactive"]
];

const STATUS_LABELS = { new: "New", active: "Active", inactive: "Inactive" };
const STATUS_CLASSES = {
  new: "border-emerald-400/40 bg-emerald-400/10 text-emerald-100",
  active: "border-sky-400/40 bg-sky-400/10 text-sky-100",
  inactive: "border-white/15 bg-white/5 text-slate-300"
};

function formatDate(value) {
  if (!value) return "No activity yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No activity yet";
  return date.toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

export default function AdminUsersPage() {
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (nextFilter, nextSearch) => {
    setLoading(true);
    try {
      const { data } = await api.get("/users/admin/overview", {
        params: { filter: nextFilter, search: nextSearch.trim(), limit: 100 }
      });
      setStats(data.stats || null);
      setUsers(Array.isArray(data.users) ? data.users : []);
      setTotalMatched(data.totalMatched || 0);
      setError("");
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load users. Please try again."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => load(filter, search), search ? 350 : 0);
    return () => window.clearTimeout(timer);
  }, [filter, search, load]);

  const statTiles = stats
    ? [
        ["Total users", stats.totalUsers],
        ["New today", stats.newToday],
        ["New this week", stats.newThisWeek],
        ["New this month", stats.newThisMonth],
        ["Active today", stats.activeToday],
        ["Active 7 days", stats.active7Days],
        ["Active 30 days", stats.active30Days]
      ]
    : [];

  return (
    <main className="space-y-5">
      <div>
        <p className="fx-eyebrow">Admin</p>
        <h1 className="mt-1 text-2xl font-bold text-white sm:text-3xl">Users</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-400">
          Newest registered users first. Active means their last login or activity in the app.
          Admin account is not counted. Contact details are masked.
        </p>
      </div>

      <AdminPageNav
        backTo="/admin"
        backLabel="Admin home"
        ariaLabel="User pages"
        items={[
          { to: "/admin/users", label: "Users", end: true },
          { to: "/admin/customers", label: "Customers" },
          { to: "/admin/customers/history", label: "History by phone" }
        ]}
      />

      {error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-100" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => load(filter, search)} className="fx-chip-btn">Retry</button>
        </div>
      ) : null}

      {statTiles.length ? (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="User counts">
          {statTiles.map(([label, value]) => (
            <div key={label} className="fx-stat">
              <p>{label}</p>
              <span className="v">{value}</span>
            </div>
          ))}
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            className={
              filter === value
                ? "min-h-[44px] rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white"
                : "min-h-[44px] rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white"
            }
          >
            {label}
          </button>
        ))}
        <label className="flex min-h-[44px] min-w-52 flex-1 items-center gap-2 rounded-full border border-white/10 bg-slate-950/40 px-4 py-2">
          <Search size={15} className="shrink-0 text-slate-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, email, or phone"
            className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
            aria-label="Search users"
          />
        </label>
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-300">
          <LoaderCircle size={20} className="mx-auto mb-2 animate-spin" />
          Loading users...
        </p>
      ) : users.length ? (
        <section className="space-y-2.5" aria-label="Registered users, newest first">
          <p className="text-xs text-slate-500">
            Showing {users.length} of {totalMatched} user{totalMatched === 1 ? "" : "s"}, newest first.
          </p>
          {users.map((user) => (
            <article key={user.id} className="fx-card rounded-[22px] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-bold text-white">{user.name}</p>
                  <p className="truncate text-sm text-slate-400">
                    {[user.email, user.phone].filter(Boolean).join(" · ") || "No contact on file"}
                  </p>
                </div>
                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${STATUS_CLASSES[user.status] || STATUS_CLASSES.inactive}`}>
                  {STATUS_LABELS[user.status] || "Inactive"}
                </span>
              </div>
              <details className="mt-2">
                <summary className="cursor-pointer text-xs font-semibold text-slate-400">Details</summary>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Joined</dt>
                    <dd className="mt-0.5 text-slate-200">{formatDate(user.joinedAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Last active</dt>
                    <dd className="mt-0.5 text-slate-200">{formatDate(user.lastActiveAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Bookings</dt>
                    <dd className="mt-0.5 text-slate-200">{user.bookings}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide text-slate-500">Bids</dt>
                    <dd className="mt-0.5 text-slate-200">{user.bids}</dd>
                  </div>
                </dl>
              </details>
            </article>
          ))}
        </section>
      ) : (
        <div className="fx-card rounded-[24px] p-8 text-center">
          <Users size={30} className="mx-auto text-slate-500" />
          <p className="mt-3 font-semibold text-white">No users here yet</p>
          <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-400">
            {search || filter !== "all"
              ? "No registered user matches this filter or search."
              : "Registered accounts will appear here, newest first. Guest bookings stay in Repairs."}
          </p>
        </div>
      )}
    </main>
  );
}
