import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Ban, CheckCircle2, ChevronDown, Circle, CircleDot } from "lucide-react";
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
        ["Claim code", repair?.claim?.otp ? "Shown to customer" : repair?.claim?.hasOtp ? "Appears after payment is settled" : "Not generated yet"]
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

// Progress display (MJ, Jan 1, 2027): the indicator shows every step
// minimized - completed, current, upcoming - but future steps are not
// pages here. Only the current step and a minimized completed summary
// are shown; upcoming steps appear in the indicator only. Backend
// no-skip / no-basta-undo protections are unchanged.
const DISPLAY_STATE = { completed: "completed", current: "current", closed: "closed", locked: "upcoming" };

export default function RepairProcessWizard({ repair, role = "customer" }) {
  const process = useMemo(() => repair?.process || fallbackProcess(repair), [repair]);
  const [showCompleted, setShowCompleted] = useState(false);

  useEffect(() => {
    setShowCompleted(false);
  }, [repair?._id, repair?.status, process.currentStep]);

  if (!repair) return null;
  const steps = process.steps.map((step) => ({ ...step, displayState: DISPLAY_STATE[step.state] || "upcoming" }));
  const current = steps.find((step) => step.state === "current") || steps.find((step) => step.key === process.currentStep) || steps[0];
  const completedSteps = steps.filter((step) => step.state === "completed");
  const isAdmin = role === "admin";

  return (
    <section className="fx-card rounded-[24px] p-4" aria-label="Repair progress">
      <div className="min-w-0">
        <p className="fx-eyebrow">Repair progress</p>
        <h2 className="mt-1 text-lg font-extrabold text-white">Now: {current?.label}</h2>
        <p className="mt-1 text-sm text-slate-300">
          Next: <strong className="text-white">{process.nextAction}</strong>
        </p>
      </div>

      <ol className="mt-4 flex flex-wrap gap-1.5" aria-label="Repair steps progress">
        {steps.map((step, index) => {
          const Icon = step.displayState === "completed" ? CheckCircle2 : step.displayState === "closed" ? Ban : step.displayState === "current" ? CircleDot : Circle;
          return (
            <li
              key={step.key}
              aria-current={step.displayState === "current" ? "step" : undefined}
              aria-label={`${index + 1}. ${step.label}: ${step.displayState}`}
              className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-bold ${
                step.displayState === "current"
                  ? "border-brand-400/50 bg-brand-500 text-white"
                  : step.displayState === "completed"
                    ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-100"
                    : step.displayState === "closed"
                      ? "border-rose-300/30 bg-rose-400/10 text-rose-100"
                      : "border-white/10 bg-white/5 text-slate-400"
              }`}
            >
              <Icon size={14} />
              <span>{step.shortLabel}</span>
              <span className="text-[9px] uppercase tracking-[0.14em] opacity-80">{step.displayState}</span>
            </li>
          );
        })}
      </ol>

      {completedSteps.length ? (
        <div className="mt-2 rounded-[20px] border border-white/10 bg-slate-950/30">
          <button
            type="button"
            aria-expanded={showCompleted}
            onClick={() => setShowCompleted((value) => !value)}
            className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-bold text-white"
          >
            <span>Completed: {completedSteps.map((step) => step.shortLabel).join(" · ")}</span>
            <ChevronDown size={16} className={showCompleted ? "rotate-180 transition" : "transition"} />
          </button>
          {showCompleted ? (
            <div className="space-y-4 px-4 pb-4">
              {completedSteps.map((step) => (
                <div key={step.key}>
                  <p className="flex items-center gap-2 text-sm font-extrabold text-emerald-100">
                    <CheckCircle2 size={15} /> {step.label}
                  </p>
                  <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                    {stepSummary(step.key, repair).map(([label, value]) => (
                      <div key={label} className="rounded-2xl border border-white/10 bg-white/5 p-3">
                        <dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">{label}</dt>
                        <dd className="mt-1 break-words text-sm font-semibold text-white">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
              <p className="text-xs leading-5 text-slate-400">Completed steps stay saved as summary. Corrections go through Admin with a reason and audit history.</p>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 rounded-[20px] border border-white/10 bg-slate-950/30 p-4" aria-live="polite">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Current step</p>
            <h3 className="mt-1 font-extrabold text-white">{current?.label}</h3>
            {current?.description ? <p className="mt-1 text-sm leading-6 text-slate-300">{current.description}</p> : null}
          </div>
          {isAdmin && current?.adminTab ? (
            <Link
              to={`/admin/repairs/${repair._id}/${current.adminTab}`}
              className="inline-flex min-h-[48px] items-center justify-center whitespace-nowrap rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-bold text-white"
            >
              Open current step
            </Link>
          ) : null}
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {stepSummary(current?.key, repair).map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">{label}</dt>
              <dd className="mt-1 break-words text-sm font-semibold text-white">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
