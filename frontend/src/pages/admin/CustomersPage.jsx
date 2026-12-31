import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Phone, Search } from "lucide-react";
import { peso } from "../../utils/commerce";
import { formatRepairDateTime, getRepairStatusLabel } from "../../utils/repairs";
import api from "../../api/client";
import LoadingScreen from "../../components/common/LoadingScreen";
import AdminPageNav from "../../components/admin/AdminPageNav";

// Phase 2: simple customer list for the repair shop. Seller applications,
// payouts, appeals, and discipline tools are disabled.
export default function CustomersPage({ view = "list" }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [phoneSearch, setPhoneSearch] = useState("");
  const [phoneResult, setPhoneResult] = useState(null);
  const [phoneError, setPhoneError] = useState("");
  const [phoneBusy, setPhoneBusy] = useState(false);

  async function searchByPhone(event) {
    event.preventDefault();
    setPhoneBusy(true);
    setPhoneError("");
    setPhoneResult(null);
    try {
      const { data } = await api.get("/repairs/admin/customers/search", {
        params: { phone: phoneSearch.trim() }
      });
      setPhoneResult(data);
    } catch (requestError) {
      setPhoneError(requestError.response?.data?.message || "Could not search that number. Please try again.");
    } finally {
      setPhoneBusy(false);
    }
  }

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
        <h1 className="mt-2 text-3xl font-semibold text-white">{view === "history" ? "Customer history by phone" : "Customers"}</h1>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Accounts registered on the repair site. Guest repair requests are in the Repairs list
          with the name and contact number they gave.
        </p>
      </div>

      {error ? (
        <div className="rounded-2xl border border-rose-300/20 bg-rose-400/10 p-4 text-sm text-rose-50">{error}</div>
      ) : null}

      <AdminPageNav ariaLabel="Customer pages" items={[
        { to: "/admin/users", label: "Users" },
        { to: "/admin/customers", label: "Customer list", end: true },
        { to: "/admin/customers/history", label: "History by phone" }
      ]} />

      {view === "history" ? (
      <section className="rounded-[28px] border border-white/10 bg-white/5 p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-white">Repeat customer by phone</h2>
        <p className="mt-1 text-sm leading-6 text-slate-400">
          Search a contact number to see the customer's full repair history, guest or account holder.
        </p>
        <form onSubmit={searchByPhone} className="mt-4 flex flex-wrap items-center gap-3">
          <label className="flex min-w-56 flex-1 items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3">
            <Phone size={16} className="shrink-0 text-slate-400" />
            <input
              value={phoneSearch}
              onChange={(e) => setPhoneSearch(e.target.value)}
              placeholder="09xx xxx xxxx"
              inputMode="tel"
              className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
            />
          </label>
          <button
            type="submit"
            disabled={phoneBusy || phoneSearch.replace(/\D/g, "").length < 7}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-brand-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {phoneBusy ? "Searching..." : "Search history"}
          </button>
        </form>
        {phoneError ? (
          <div className="mt-4 rounded-2xl border border-rose-300/20 bg-rose-400/10 p-4 text-sm text-rose-50">{phoneError}</div>
        ) : null}
        {phoneResult ? (
          <div className="mt-4">
            <p className="text-sm text-slate-300">
              {phoneResult.count} repair(s) on this number - total paid {peso(phoneResult.totalPaid || 0)}
            </p>
            {phoneResult.repairs?.length ? (
              <div className="mt-3 grid gap-2">
                {phoneResult.repairs.map((repair) => (
                  <article key={repair._id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-slate-950/30 px-4 py-3 text-sm">
                    <div>
                      <Link to={`/admin/repairs/${repair._id}/overview`} className="font-semibold text-white underline-offset-4 hover:underline">
                        {repair.requestNumber}
                      </Link>
                      <p className="text-slate-400">
                        {[repair.customerName, [repair.device?.brand, repair.device?.model || repair.device?.type].filter(Boolean).join(" "), getRepairStatusLabel(repair.status)]
                          .filter(Boolean)
                          .join(" - ")}
                      </p>
                    </div>
                    <p className="text-slate-400">{formatRepairDateTime(repair.createdAt)}</p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-400">No repair history for this number.</p>
            )}
          </div>
        ) : null}
      </section>
      ) : (
      <>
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
                  {user.role === "seller" ? "Legacy account" : "Customer"}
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
      </>
      )}
    </div>
  );
}
