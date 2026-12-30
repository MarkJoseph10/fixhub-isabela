import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import api from "../../api/client";
import LoadingScreen from "../../components/common/LoadingScreen";

// Phase 2: simple customer list for the repair shop. Seller applications,
// payouts, appeals, and discipline tools are disabled.
export default function CustomersPage() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    api
      .get("/users")
      .then(({ data }) => {
        if (!cancelled) setUsers(Array.isArray(data) ? data : []);
      })
      .catch((requestError) => {
        if (!cancelled) {
          setError(requestError.response?.data?.message || "Unable to load customers.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const customers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return users
      .filter((user) => user.role !== "admin")
      .filter((user) => {
        if (!term) return true;
        return [user.name, user.email, user.phone]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      });
  }, [search, users]);

  if (loading) {
    return <LoadingScreen label="Loading customers..." />;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Admin</p>
        <h1 className="mt-2 text-3xl font-semibold text-white">Customers</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Accounts registered on the repair site. Guest repair requests are in the Repairs list
          with the name and contact number they gave.
        </p>
      </div>

      {error ? (
        <div className="rounded-2xl border border-rose-300/20 bg-rose-400/10 p-4 text-sm text-rose-50">{error}</div>
      ) : null}

      <label className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
        <Search size={16} className="shrink-0 text-slate-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, or phone"
          className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
        />
      </label>

      {customers.length ? (
        <div className="grid gap-3">
          {customers.map((user) => (
            <article
              key={user._id || user.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-white/10 bg-white/5 p-4"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold text-white">{user.name || "Customer"}</p>
                <p className="truncate text-sm text-slate-400">{user.email || ""}</p>
              </div>
              <div className="text-right text-sm">
                <p className="text-slate-200">{user.phone || "No phone on file"}</p>
                <p className="text-xs uppercase tracking-[0.18em] text-slate-500">
                  {user.role === "seller" ? "Old seller account" : "Customer"}
                </p>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-[24px] border border-dashed border-white/10 bg-white/5 p-6 text-sm leading-6 text-slate-400">
          {search
            ? "No customer matches that search."
            : "No registered customers yet. Guest repair requests still appear in Repairs."}
        </div>
      )}
    </div>
  );
}
