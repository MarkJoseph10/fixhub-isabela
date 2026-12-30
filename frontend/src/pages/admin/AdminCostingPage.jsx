import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../api/client";
import LoadingScreen from "../../components/common/LoadingScreen";
import { peso } from "../../utils/commerce";
import { formatRepairDateTime, getRepairStatusLabel } from "../../utils/repairs";
import { OpsNotice, OpsPageHead, opsCardClass, opsError } from "../../components/repair/opsUi";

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

export default function AdminCostingPage() {
  const [summary, setSummary] = useState(null);
  const [repairs, setRepairs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    const { data } = await api.get("/repairs/admin/costing-summary");
    setSummary(data.summary);
    setRepairs(data.repairs || []);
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
        title="Job costing / profit"
        description="Profit = total paid - parts cost - other cost. Set costing on each repair (Repairs, Job costing section). Admin only."
      />
      <OpsNotice error={error} onRetry={() => { setError(""); load().catch((e) => setError(opsError(e, "Still could not load costing."))); }} />
      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryCard title={`Today (${summary?.dateKey || ""})`} bucket={summary?.today} />
        <SummaryCard title={`This month (${summary?.monthKey || ""})`} bucket={summary?.month} />
        <SummaryCard title="All paid repairs" bucket={summary?.all} />
      </div>

      {repairs.length ? (
        <div className="grid gap-3">
          {repairs.map((repair) => (
            <article key={repair._id} className="rounded-[24px] border border-white/10 bg-white/5 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link to={`/admin/repairs?repair=${repair._id}`} className="font-semibold text-white underline-offset-4 hover:underline">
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
      ) : (
        <div className="rounded-[24px] border border-dashed border-white/10 px-6 py-14 text-center text-sm text-slate-400">
          No repair records yet. Once a repair is paid, its costing and profit will appear here.
        </div>
      )}
    </div>
  );
}
