import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, LoaderCircle } from "lucide-react";
import { assignTechnician, fetchTechniciansAdmin, finalApproval, markPayoutPaid } from "../../services/technicianService";
import { peso } from "../../utils/commerce";
import { formatRepairDateTime } from "../../utils/repairs";

const errText = (e, fallback) => e?.response?.data?.message || fallback;

// ADMIN ONLY assign panel (sample screen 4). The technician never sees
// this. Also hosts Admin final approval + payout for the same job.
export default function AssignTechnicianPanel({ repair, onChanged }) {
  const [technicians, setTechnicians] = useState([]);
  const [choice, setChoice] = useState(repair.assignment?.assigneeType || "unassigned");
  const [technicianId, setTechnicianId] = useState(repair.assignment?.technician?._id || "");
  const [deadline, setDeadline] = useState("");
  const [responseHours, setResponseHours] = useState("");
  const [shareContact, setShareContact] = useState(Boolean(repair.assignment?.shareCustomerContact));
  const [amountCollected, setAmountCollected] = useState("");
  const [partsCost, setPartsCost] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try { const data = await fetchTechniciansAdmin(repair._id); setTechnicians(data.technicians || []); }
    catch { /* assign to Me/Unassigned still works without the list */ }
  }, [repair._id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    setChoice(repair.assignment?.assigneeType || "unassigned");
    setTechnicianId(repair.assignment?.technician?._id || "");
  }, [repair._id, repair.assignment?.assigneeType, repair.assignment?.technician?._id]);

  async function act(key, fn, done) {
    setBusy(key); setError(""); setMessage("");
    try { const data = await fn(); setMessage(done); onChanged?.(data?.repairRequest); await load(); }
    catch (e) { setError(errText(e, "Action failed. Try again.")); }
    finally { setBusy(""); }
  }

  const current = repair.assignment || {};
  const approval = repair.finalApproval || {};
  return (
    <section id="assign-technician-panel" className="fx-clean-scope fx-card scroll-mt-24 p-4 sm:p-5" aria-label="Assign technician, admin only">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="fx-eyebrow">Admin only</p>
          <h2 className="mt-1 text-lg font-extrabold">Assign technician</h2>
          <p className="text-sm fx-dim">
            Current: {current.assigneeType === "technician"
              ? `${current.technician?.name || "Technician"} (${current.responseStatus})`
              : current.assigneeType === "admin" ? "Me (Admin)" : "Unassigned"}
            {current.deadlineAt ? ` · Deadline ${formatRepairDateTime(current.deadlineAt)}` : ""}
          </p>
        </div>
        <span className="fx-rolechip fx-rolechip-admin">Admin assigns</span>
      </div>
      {error ? <p role="alert" className="mt-3 text-sm font-bold">{error}</p> : null}
      {message ? <p role="status" className="mt-3 text-sm font-bold">{message}</p> : null}

      <fieldset className="mt-4">
        <legend className="text-sm font-extrabold">Admin assigns this job to:</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {[["admin", "Me (Admin)"], ["technician", "Technician"], ["unassigned", "Unassigned"]].map(([value, label]) => (
            <label key={value} className={`flex min-h-[52px] cursor-pointer items-center gap-2 rounded-2xl border p-3 font-bold ${choice === value ? "border-[var(--fx-acc1)] bg-[var(--fx-accsoft)]" : ""}`} style={{ borderColor: choice === value ? undefined : "var(--fx-line)" }}>
              <input type="radio" name={`assignee-${repair._id}`} value={value} checked={choice === value} onChange={() => setChoice(value)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      {choice === "technician" ? (
        <div className="mt-3 space-y-2" role="radiogroup" aria-label="Choose technician">
          {technicians.length ? technicians.map((tech) => (
            <label key={tech._id} className={`flex cursor-pointer flex-wrap items-center gap-2 rounded-2xl border p-3 ${!tech.canAssign ? "opacity-60" : ""}`} style={{ borderColor: "var(--fx-line)" }}>
              <input type="radio" name={`tech-${repair._id}`} disabled={!tech.canAssign} checked={technicianId === tech._id} onChange={() => setTechnicianId(tech._id)} />
              <span className="font-extrabold">{tech.name}</span>
              {tech.skillMatch > 0 ? <span className="fx-chip-btn">Skill match</span> : null}
              <span className="text-sm fx-dim">{tech.availability} · {tech.workloadLabel} · {tech.skills.join(", ") || "no skills set"}</span>
              {!tech.canAssign ? <span className="text-sm font-bold">Cannot assign — {tech.cannotAssignReason}</span> : null}
            </label>
          )) : (
            <p className="text-sm fx-dim">No technicians yet. <Link className="font-bold underline" to="/admin/technicians">Create or invite a technician</Link> — or assign to Me (Admin). No technician is required.</p>
          )}
        </div>
      ) : null}

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-bold">Job deadline (optional)
          <input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="mt-1 w-full border p-2.5 font-normal" />
        </label>
        <label className="text-sm font-bold">Respond within hours (optional)
          <input type="number" min="1" inputMode="numeric" value={responseHours} onChange={(e) => setResponseHours(e.target.value)} className="mt-1 w-full border p-2.5 font-normal" placeholder="e.g. 12" />
        </label>
        <label className="flex items-end gap-2 pb-2 text-sm font-bold">
          <input type="checkbox" checked={shareContact} onChange={(e) => setShareContact(e.target.checked)} />
          Share customer contact with technician
        </label>
      </div>
      <button type="button" disabled={busy === "assign" || (choice === "technician" && !technicianId)} className="fx-btn-primary mt-4 w-full sm:w-auto"
        onClick={() => act("assign", () => assignTechnician(repair._id, {
          assigneeType: choice,
          technicianId: choice === "technician" ? technicianId : "",
          deadlineAt: deadline ? new Date(deadline).toISOString() : null,
          responseDeadlineHours: responseHours ? Number(responseHours) : null,
          shareCustomerContact: shareContact
        }), "Assignment saved. The technician was notified to accept or decline.")}>
        {busy === "assign" ? <LoaderCircle className="animate-spin" size={16} /> : <CheckCircle2 size={16} />}
        Assign technician
      </button>

      {repair.status === "for_approval" ? (
        <div className="mt-6 border-t pt-5" style={{ borderColor: "var(--fx-line)" }}>
          <h3 className="font-extrabold">Admin final approval</h3>
          <p className="mt-1 text-sm fx-dim">Technician marked this done. It completes only after you approve. Work notes: {approval.workNotes || "—"}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-bold">Amount collected (₱)
              <input type="number" min="0" inputMode="decimal" value={amountCollected} onChange={(e) => setAmountCollected(e.target.value)} className="mt-1 w-full border p-2.5 font-normal" required />
            </label>
            <label className="text-sm font-bold">Parts / direct cost (₱)
              <input type="number" min="0" inputMode="decimal" value={partsCost} onChange={(e) => setPartsCost(e.target.value)} className="mt-1 w-full border p-2.5 font-normal" placeholder="0" />
            </label>
            <label className="text-sm font-bold">Note
              <input value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 w-full border p-2.5 font-normal" />
            </label>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button type="button" disabled={busy === "approve"} className="fx-btn-primary"
              onClick={() => act("approve", () => finalApproval(repair._id, { action: "approve", amountCollected: Number(amountCollected), partsCost: Number(partsCost || 0), note }), "Approved and completed. Earnings recorded.")}>
              Approve &amp; complete
            </button>
            <button type="button" disabled={busy === "sendback"} className="fx-btn-ghost"
              onClick={() => act("sendback", () => finalApproval(repair._id, { action: "send_back", note }), "Sent back to the technician.")}>
              Send back with note
            </button>
          </div>
        </div>
      ) : null}

      {approval.status === "approved" ? (
        <div className="mt-6 border-t pt-5 text-sm" style={{ borderColor: "var(--fx-line)" }}>
          <h3 className="font-extrabold">Earnings split (Admin)</h3>
          <p className="mt-1 fx-dim">
            Collected {peso(approval.amountCollected || 0)} − parts {peso(approval.partsCost || 0)} = net {peso(approval.netAmount || 0)} ·
            Technician {peso(approval.technicianShare || 0)} · FixHub {peso(approval.fixhubShare || 0)} ·
            Payout: {approval.payoutStatus}
          </p>
          {approval.payoutStatus === "unpaid" ? (
            <button type="button" disabled={busy === "payout"} className="fx-btn-ghost mt-3"
              onClick={() => {
                const reference = window.prompt("Payout reference (optional)") || "";
                act("payout", () => markPayoutPaid(repair._id, { reference }), "Payout marked paid.");
              }}>
              Mark technician payout paid
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
