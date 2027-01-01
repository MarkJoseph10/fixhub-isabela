import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Ban, CheckCircle2, CircleDot, Lock } from "lucide-react";
import { formatRepairDateTime, getRepairStatusLabel } from "../../utils/repairs";
import { peso } from "../../utils/commerce";

const FALLBACK_STEPS = [
  ["submitted", "Submitted", "Booking submitted", "customer"],
  ["review", "Review", "Review / diagnosis", "diagnosis"],
  ["quote", "Quote", "Quote approval", "payment"],
  ["schedule", "Schedule", "Schedule", "overview"],
  ["repair", "Repair", "Repair", "diagnosis"],
  ["ready", "Payment", "Payment / pickup", "payment"],
  ["completed", "Completed", "Completed archive", "history"]
];

function fallbackProcess(repair) {
  const indexByStatus = {
    pending: 0,
    reviewing: 1,
    quoted: 2,
    rejected: 2,
    approved: 3,
    scheduled: 3,
    in_progress: 4,
    waiting_parts: 4,
    for_approval: 4,
    ready_for_pickup: 5,
    completed: 6,
    cancelled: -1
  };
  const current = indexByStatus[repair?.status] ?? 0;
  return {
    currentStep: FALLBACK_STEPS[Math.max(0, current)]?.[0] || "submitted",
    nextAction: getRepairStatusLabel(repair?.status),
    steps: FALLBACK_STEPS.map(([key, shortLabel, label, adminTab], index) => ({
      key,
      shortLabel,
      label,
      adminTab,
      description: "",
      state: repair?.status === "completed" ? "completed" : index < current ? "completed" : index === current ? "current" : "locked",
      viewable: index <= current,
      editable: index === current,
      locked: index !== current
    })),
    locks: {}
  };
}

function stepSummary(stepKey, repair) {
  const quoteTotal = Number(repair?.quote?.approvedAmount || repair?.quote?.total || 0);
  switch (stepKey) {
    case "submitted":
      return [
        ["Request", repair?.requestNumber || "Not set"],
        ["Customer", repair?.customerName || repair?.customer?.name || "Customer"],
        ["Device", [repair?.device?.brand, repair?.device?.model || repair?.device?.type].filter(Boolean).join(" ") || "Not set"],
        ["Issue", repair?.issueDescription || "No issue saved"]
      ];
    case "review":
      return [
        ["Status", getRepairStatusLabel(repair?.status)],
        ["Technician notes", repair?.technicianNotes || "No diagnosis notes yet"],
        ["Preferred time", repair?.preferredScheduleAt ? formatRepairDateTime(repair.preferredScheduleAt) : "Not set"]
      ];
    case "quote":
      return [
        ["Quote status", repair?.quote?.status || "none"],
        ["Total", peso(quoteTotal)],
        ["Labor / parts / other", `${peso(repair?.quote?.laborFee || 0)} / ${peso(repair?.quote?.partsFee || 0)} / ${peso(repair?.quote?.otherFee || 0)}`],
        ["Customer decision", repair?.quote?.customerRespondedAt ? formatRepairDateTime(repair.quote.customerRespondedAt) : "Waiting"]
      ];
    case "schedule":
      return [
        ["Schedule", repair?.scheduledAt ? formatRepairDateTime(repair.scheduledAt) : "Not scheduled yet"],
        ["Schedule note", repair?.scheduleNotes || "No note"],
        ["Slots", `${(repair?.availableSlots || []).length} saved slot(s)`]
      ];
    case "repair":
      return [
        ["Repair status", getRepairStatusLabel(repair?.status)],
        ["Assigned", repair?.assignment?.technician?.name || (repair?.assignment?.assigneeType === "admin" ? "Me (Admin)" : "Unassigned")],
        ["Final summary", repair?.finalSummary || "No final summary yet"],
        ["Parts used", `${(repair?.partsUsed || []).length} part record(s)`]
      ];
    case "ready":
      return [
        ["Amount due", peso(quoteTotal)],
        ["Payment", repair?.quote?.paymentStatus || "unpaid"],
        ["Method", repair?.quote?.paymentMethod || "Not set"],
        ["Claim code", repair?.claim?.otp ? "Unlocked for customer" : repair?.claim?.hasOtp ? "Locked until payment is settled" : "Not generated yet"]
      ];
    case "completed":
      return [
        ["Completed", repair?.completedAt ? formatRepairDateTime(repair.completedAt) : "Not completed yet"],
        ["Payment", repair?.quote?.paymentStatus || "unpaid"],
        ["Warranty until", repair?.warranty?.expiresAt ? formatRepairDateTime(repair.warranty.expiresAt) : "Not set"],
        ["Rating", repair?.rating?.createdAt ? `${repair.rating.rating}/5` : "Not rated yet"]
      ];
    default:
      return [["Status", getRepairStatusLabel(repair?.status)]];
  }
}

export default function RepairProcessWizard({ repair, role = "customer" }) {
  const process = useMemo(() => repair?.process || fallbackProcess(repair), [repair]);
  const [viewStep, setViewStep] = useState(process.currentStep);

  useEffect(() => {
    setViewStep(process.currentStep);
  }, [repair?._id, repair?.status, process.currentStep]);

  if (!repair) return null;
  const selected = process.steps.find((step) => step.key === viewStep) || process.steps.find((step) => step.key === process.currentStep) || process.steps[0];
  const selectedSummary = stepSummary(selected?.key, repair);
  const isAdmin = role === "admin";

  return (
    <section className="fx-card rounded-[24px] p-4" aria-label="Locked repair process">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="fx-eyebrow">Locked step process</p>
          <h2 className="mt-1 text-lg font-extrabold text-white">No skipping. No basta undo.</h2>
          <p className="mt-1 text-sm text-slate-300">
            Next: <strong className="text-white">{process.nextAction}</strong>. Completed steps can be viewed back, but editing stays locked.
          </p>
        </div>
        <span className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-amber-300/30 bg-amber-400/10 px-4 py-2 text-sm font-bold text-amber-100">
          <Lock size={15} /> Server locked
        </span>
      </div>

      <div className="mt-4 flex gap-2 overflow-x-auto pb-2" role="list" aria-label="Repair steps">
        {process.steps.map((step, index) => {
          const active = selected?.key === step.key;
          const Icon = step.state === "completed" ? CheckCircle2 : step.state === "closed" ? Ban : step.state === "current" ? CircleDot : Lock;
          return (
            <button
              key={step.key}
              type="button"
              role="listitem"
              disabled={!step.viewable}
              aria-current={step.state === "current" ? "step" : undefined}
              aria-label={`${index + 1}. ${step.label}: ${step.state}`}
              onClick={() => setViewStep(step.key)}
              className={`inline-flex min-h-[52px] shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-55 ${
                active
                  ? "border-brand-400/50 bg-brand-500 text-white"
                  : step.state === "completed"
                    ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-100"
                    : step.state === "current"
                      ? "border-cyan-300/40 bg-cyan-400/10 text-cyan-100"
                      : step.state === "closed"
                        ? "border-rose-300/30 bg-rose-400/10 text-rose-100"
                        : "border-white/10 bg-white/5 text-slate-300"
              }`}
            >
              <Icon size={16} />
              <span>{index + 1}. {step.shortLabel}</span>
              <span className="text-[10px] uppercase tracking-[0.14em] opacity-80">{step.state}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 rounded-[20px] border border-white/10 bg-slate-950/30 p-4" aria-live="polite">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">{selected?.state} step</p>
            <h3 className="mt-1 font-extrabold text-white">{selected?.label}</h3>
            {selected?.description ? <p className="mt-1 text-sm leading-6 text-slate-300">{selected.description}</p> : null}
          </div>
          {isAdmin && selected?.adminTab ? (
            <Link
              to={`/admin/repairs/${repair._id}/${selected.adminTab}`}
              className="inline-flex min-h-[48px] items-center justify-center whitespace-nowrap rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-bold text-white"
            >
              {selected.state === "current" ? "Open current step" : "View locked step"}
            </Link>
          ) : null}
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {selectedSummary.map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">{label}</dt>
              <dd className="mt-1 break-words text-sm font-semibold text-white">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 flex items-start gap-2 text-sm leading-6 text-amber-100">
          <Lock size={16} className="mt-1 shrink-0" />
          <span>
            {selected?.state === "current"
              ? "Only this current step can be edited. Future steps stay locked until this step is finished."
              : "Back-view is read-only. Corrections need the Admin reopen/cancel path with reason, confirmation summary, and audit history."}
          </span>
        </p>
      </div>
    </section>
  );
}
