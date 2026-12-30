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
    description: "Lahat ng repair: customer, device, issue, quote, costing, kita, warranty, dates."
  },
  {
    kind: "customers",
    title: "Customers CSV",
    description: "Customer list galing sa repairs: pangalan, contact number, ilang repair, total paid, huling repair."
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
      URL.revokeObjectURL(url);
      setMessage(`Na-download ang ${filename}.`);
    } catch (e) {
      setError(opsError(e, "Hindi ma-download ang CSV."));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-6">
      <OpsPageHead
        title="CSV backup"
        description="I-download ang records bilang CSV para may sariling kopya ka sa phone o PC. Admin lang ito - may contact numbers at costing ang laman, huwag i-share publicly."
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
