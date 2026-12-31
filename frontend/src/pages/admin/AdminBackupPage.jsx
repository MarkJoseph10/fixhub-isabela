import { useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import api from "../../api/client";
import {
  OpsNotice,
  OpsPageHead,
  opsCardClass,
  opsError,
  opsPrimaryBtn
} from "../../components/repair/opsUi";
import AdminPageNav from "../../components/admin/AdminPageNav";

const EXPORTS = [
  {
    kind: "repairs",
    title: "Repairs CSV",
    description: "All repairs: customer, device, issue, quote, costing, profit, warranty, dates."
  },
  {
    kind: "customers",
    title: "Customers CSV",
    description: "Customer list from repairs: name, contact number, repair count, total paid, last repair."
  },
  {
    kind: "json",
    title: "Full JSON backup",
    description: "Repairs, customers, inventory, and estimate rates in one file. Pickup codes and secrets are removed. Keep it private."
  },
  {
    kind: "inventory",
    title: "Inventory CSV",
    description: "Parts inventory: compatible models, stock, cost, supplier note, low stock flag."
  }
];

export default function AdminBackupPage({ view = "export" }) {
  const [dryRun, setDryRun] = useState(null);
  const [pendingBackup, setPendingBackup] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function download(kind) {
    setBusy(kind);
    setError("");
    setMessage("");
    try {
      const response = await api.get(`/repairs/admin/export/${kind}`, { responseType: "blob" });
      const disposition = response.headers["content-disposition"] || "";
      const filename = disposition.match(/filename="([^"]+)"/)?.[1] || `fixhub-${kind}.${kind === "json" ? "json" : "csv"}`;
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(`Downloaded ${filename}.`);
    } catch (e) {
      setError(opsError(e, "The backup was not downloaded. Please try again."));
    } finally {
      setBusy("");
    }
  }

  async function validateBackupFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy("dry-run");
    setError("");
    setMessage("");
    setDryRun(null);
    setPendingBackup(null);
    try {
      const backup = JSON.parse(await file.text());
      const { data } = await api.post("/repairs/admin/backup/dry-run", { backup });
      setDryRun(data.report);
      setPendingBackup(data.report?.valid ? backup : null);
      setMessage(data.message);
    } catch (e) {
      const report = e.response?.data?.report;
      if (report) setDryRun(report);
      setError(e instanceof SyntaxError ? "That file is not valid JSON." : opsError(e, "Backup validation failed. Nothing was imported."));
    } finally {
      setBusy("");
    }
  }

  async function importPendingBackup() {
    if (!pendingBackup) return;
    setBusy("import");
    setError("");
    setMessage("");
    try {
      const { data } = await api.post("/repairs/admin/backup/import", { backup: pendingBackup });
      setMessage(data.message);
      setDryRun(data.report);
      setPendingBackup(null);
      if (data.failed?.length) setError(`Some records could not be created: ${data.failed.join("; ")}`);
    } catch (e) {
      setError(opsError(e, "Backup import failed. Existing records were not changed."));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-6">
      <OpsPageHead
        title={view === "restore" ? "Restore backup" : "Backup / export"}
        description={view === "restore" ? "Validate a JSON backup first, then import missing records only. Existing records are never overwritten or deleted." : "Download records as CSV or a full JSON backup to keep your own copy on your phone or PC. Admin only; it contains contact numbers and costing, so never share it publicly."}
      />
      <AdminPageNav ariaLabel="Backup pages" items={[
        { to: "/admin/backup", label: "Export", end: true },
        { to: "/admin/backup/restore", label: "Restore" }
      ]} />
      <OpsNotice error={error} message={message} />
      {view === "export" ? (
      <div className="grid gap-4 sm:grid-cols-2">
        {EXPORTS.map((item) => (
          <article key={item.kind} className={opsCardClass}>
            <h2 className="text-lg font-semibold text-white">{item.title}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">{item.description}</p>
            <button
              type="button"
              disabled={busy === item.kind}
              onClick={() => download(item.kind)}
              className={`${opsPrimaryBtn} mt-4 w-full`}
            >
              {busy === item.kind ? <LoaderCircle size={15} className="animate-spin" /> : <Download size={15} />}
              Download
            </button>
          </article>
        ))}
      </div>
      ) : (
      <section className={opsCardClass}>
        <h2 className="text-lg font-semibold text-white">Restore a backup file (create missing only)</h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          Pick a JSON backup to validate it first (dry-run). If it is valid, you can
          import it: only missing records are created. Existing records are skipped,
          never overwritten or deleted.
        </p>
        <label className={`${opsPrimaryBtn} mt-4 inline-flex cursor-pointer`}>
          {busy === "dry-run" ? <LoaderCircle size={15} className="animate-spin" /> : <Download size={15} />}
          Choose backup JSON
          <input type="file" accept="application/json,.json" className="hidden" onChange={validateBackupFile} />
        </label>
        {dryRun ? (
          <div className="mt-4 space-y-2 text-sm text-slate-300">
            <p>{dryRun.valid ? "Valid backup." : "Not valid."} Repairs: {dryRun.counts?.repairs || 0} (create {dryRun.wouldCreate?.repairs || 0}, skip existing {dryRun.wouldSkipExisting?.repairs || 0}) - Inventory: {dryRun.counts?.inventory || 0} (create {dryRun.wouldCreate?.inventory || 0}, skip existing {dryRun.wouldSkipExisting?.inventory || 0}) - Estimate rates: {dryRun.counts?.estimateRates || 0}</p>
            {(dryRun.errors || []).map((item) => <p key={item} className="text-rose-200">{item}</p>)}
            {(dryRun.warnings || []).map((item) => <p key={item} className="text-amber-200">{item}</p>)}
            {pendingBackup ? (
              <button type="button" disabled={busy === "import"} onClick={importPendingBackup} className={`${opsPrimaryBtn} mt-2`}>
                {busy === "import" ? <LoaderCircle size={15} className="animate-spin" /> : <Download size={15} />}
                Import missing records only
              </button>
            ) : null}
          </div>
        ) : null}
      </section>
      )}
    </div>
  );
}
