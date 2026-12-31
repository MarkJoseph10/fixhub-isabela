import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api/client";
import LoadingScreen from "../../components/common/LoadingScreen";
import { peso } from "../../utils/commerce";
import { formatRepairDateTime, getRepairStatusLabel } from "../../utils/repairs";
import { OpsNotice, OpsPageHead, opsCardClass, opsError } from "../../components/repair/opsUi";
import AdminPageNav from "../../components/admin/AdminPageNav";

function SummaryCard({ title, bucket }) {
  return (
    <article className={opsCardClass}>
      <p className="text-xs uppercase tracking-[0.24em] text-slate-400">{title}</p>
      <p className="mt-2 text-2xl font-semibold text-white">{peso(bucket?.profit || 0)}</p>
      <p className="mt-1 text-sm text-slate-400">profit · {bucket?.count || 0} paid repair(s)</p>
      <dl className="mt-4 space-y-1.5 text-sm">
        <div className="flex justify-between"><dt className="text-slate-400">Total paid</dt><dd className="text-white">{peso(bucket?.totalPaid || 0)}</dd></div>
        <div className="flex justify-between"><dt className="text-slate-400">Parts cost</dt><dd className="text-white">{peso(bucket?.partsCost || 0)}</dd></div>
        <div className="flex justify-between"><dt className="text-slate-400">Other cost</dt><dd className="text-white">{peso(bucket?.otherCost || 0)}</dd></div>
      </dl>
    </article>
  );
}

export default function AdminCostingPage({ view = "summary" }) {
  const [summary, setSummary] = useState(null);
  const [repairs, setRepairs] = useState([]);
  const [activeWarranties, setActiveWarranties] = useState([]);
  const [warrantyFilter, setWarrantyFilter] = useState("active");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    const { data } = await api.get("/repairs/admin/costing-summary");
    setSummary(data.summary);
    setRepairs(data.repairs || []);
    setActiveWarranties(data.activeWarranties || []);
  }

  useEffect(() => {
    load()
      .catch((e) => setError(opsError(e, "Could not load costing. Please tap Retry.")))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) return <LoadingScreen label="Loading job costing..." />;

  return (
    <div className="space-y-6">
      <OpsPageHead
        title={view === "warranty" ? "Warranty list" : view === "repairs" ? "Costing per repair" : "Job costing / profit"}
        description={view === "warranty" ? "Active warranties and claims across repairs. Warranty is set on each repair, Warranty / Photos page." : "Profit = total paid - parts cost - other cost. Set costing on each repair, Payment / Costing page. Admin only."}
      />
      <AdminPageNav ariaLabel="Costing pages" items={[
        { to: "/admin/costing", label: "Summary", end: true },
        { to: "/admin/costing/repairs", label: "Per repair" },
        { to: "/admin/costing/warranty", label: "Warranty" }
      ]} />
      <OpsNotice error={error} onRetry={() => { setError(""); load().catch((e) => setError(opsError(e, "Still could not load costing."))); }} />
      {view === "summary" ? (
      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryCard title={`Today (${summary?.dateKey || ""})`} bucket={summary?.today} />
        <SummaryCard title={`This month (${summary?.monthKey || ""})`} bucket={summary?.month} />
        <SummaryCard title="All paid repairs" bucket={summary?.all} />
      </div>
      ) : null}

      {view === "warranty" ? (
      <section className={opsCardClass}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">Warranty</h2>
          <div className="flex gap-2">
            {[["active", `Active (${activeWarranties.length})`], ["claims", "Claims"], ["all", "All with warranty"]].map(([key, label]) => (
              <button key={key} type="button" onClick={() => setWarrantyFilter(key)} className={`rounded-full border px-3 py-1 text-xs ${warrantyFilter === key ? "border-emerald-300/40 bg-emerald-400/10 text-emerald-100" : "border-white/10 bg-white/5 text-slate-300"}`}>{label}</button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-sm text-slate-400">Warranty days are set per repair by admin; no default period is assumed.</p>
        {(() => {
          const rows = warrantyFilter === "active"
            ? activeWarranties
            : repairs.filter((r) => warrantyFilter === "claims"
                ? r.warranty?.claimStatus && r.warranty.claimStatus !== "none"
                : r.warranty?.hasWarranty);
          if (!rows.length) return <p className="mt-4 text-sm text-slate-400">No repairs in this warranty view yet.</p>;
          return (
            <div className="mt-4 grid gap-2">
              {rows.map((repair) => (
                <div key={repair._id} className="flex flex-wrap justify-between gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm">
                  <span className="text-white">{repair.requestNumber} - {repair.customerName || "Customer"}</span>
                  <span className="text-slate-400">
                    {repair.warranty?.underWarranty ? "Under warranty" : "Warranty ended"}
                    {repair.warranty?.expiresAt ? ` until ${formatRepairDateTime(repair.warranty.expiresAt)}` : ""}
                    {repair.warranty?.claimStatus && repair.warranty.claimStatus !== "none" ? ` - claim: ${repair.warranty.claimStatus}` : ""}
                  </span>
                </div>
              ))}
            </div>
          );
        })()}
      </section>
      ) : null}

      {view === "repairs" && repairs.length ? (
        <div className="grid gap-3">
          {repairs.map((repair) => (
            <article key={repair._id} className="rounded-[24px] border border-white/10 bg-white/5 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link to={`/admin/repairs/${repair._id}/payment`} className="font-semibold text-white underline-offset-4 hover:underline">
                    {repair.requestNumber}
                  </Link>
                  <p className="mt-1 text-sm text-slate-400">
                    {[repair.customerName, [repair.device?.brand, repair.device?.model || repair.device?.type].filter(Boolean).join(" "), getRepairStatusLabel(repair.status)]
                      .filter(Boolean)
                      .join(" - ")}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {repair.costing?.paidAt ? `Paid ${formatRepairDateTime(repair.costing.paidAt)}` : "No payment recorded yet"}
                  </p>
                </div>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                  <div><dt className="text-xs text-slate-500">Parts</dt><dd className="text-white">{peso(repair.costing?.partsCost || 0)}</dd></div>
                  <div><dt className="text-xs text-slate-500">Labor</dt><dd className="text-white">{peso(repair.costing?.laborCharge || 0)}</dd></div>
                  <div><dt className="text-xs text-slate-500">Paid</dt><dd className="text-white">{peso(repair.costing?.totalPaid || 0)}</dd></div>
                  <div><dt className="text-xs text-slate-500">Profit</dt><dd className={`font-semibold ${(repair.costing?.profit || 0) < 0 ? "text-rose-200" : "text-emerald-200"}`}>{peso(repair.costing?.profit || 0)}</dd></div>
                </dl>
              </div>
            </article>
          ))}
        </div>
      ) : view === "repairs" ? (
        <div className="rounded-[24px] border border-dashed border-white/10 px-6 py-14 text-center text-sm text-slate-400">
          No repair records yet. Once a repair is paid, its costing and profit will appear here.
        </div>
      ) : null}
    </div>
  );
}
