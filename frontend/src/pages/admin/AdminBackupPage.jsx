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
    kind: "inventory",
    title: "Inventory CSV",
    description: "Parts inventory: compatible models, stock, cost, supplier note, low stock flag."
  }
];

export default function AdminBackupPage() {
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
      const filename = disposition.match(/filename="([^"]+)"/)?.[1] || `fixhub-${kind}.csv`;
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
      setError(opsError(e, "The CSV was not downloaded. Please try again."));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-6">
      <OpsPageHead
        title="CSV backup"
        description="Download records as CSV to keep your own copy on your phone or PC. Admin only; it contains contact numbers and costing, so never share it publicly."
      />
      <OpsNotice error={error} message={message} />
      <div className="grid gap-4 sm:grid-cols-3">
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
              Download CSV
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
