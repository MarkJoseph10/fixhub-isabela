import { useMemo } from "react";
import { getRepairStatusLabel } from "../../utils/repairs";

// Sequential repair flow (MJ, Jan 1, 2027): Pending -> Open -> Accept
// -> Assign -> Diagnosis -> Quote -> Waiting -> Schedule -> Start ->
// Finish -> Submit -> Approve -> Payment -> Claim -> Complete ->
// Archive. Header only: Step X of 16, current step, next step greyed,
// completed steps as one summary line. The workspace renders only the
// current step card; everything else lives behind More.
const FALLBACK_STEPS = [
  ["pending", "Pending", "Pending booking"],
  ["open", "Open", "Open booking"],
  ["accept", "Accept", "Accept booking"],
  ["assign", "Assign", "Assign technician"],
  ["diagnosis", "Diagnosis", "Diagnosis"],
  ["quote", "Quote", "Prepare quote"],
  ["waiting", "Waiting", "Waiting for customer"],
  ["schedule", "Schedule", "Schedule repair"],
  ["start", "Start", "Start repair"],
  ["finish", "Finish", "Finish repair"],
  ["submit", "Submit", "Submit finished work"],
  ["approve", "Approve", "Admin approval"],
  ["payment", "Payment", "Payment"],
  ["claim", "Claim", "Claim release"],
  ["complete", "Complete", "Complete booking"],
  ["archive", "Archive", "Completed archive"]
];

function assignmentComplete(repair) {
  const assignment = repair?.assignment || {};
  if (assignment.assigneeType === "technician") return assignment.responseStatus === "accepted";
  if (assignment.assigneeType === "admin") return true;
  return Boolean(assignment.assignedAt) && assignment.responseStatus !== "declined";
}

function fallbackIndex(repair) {
  const status = repair?.status || "pending";
  // Truthful fallback: unopened pending is Step 1. The server process
  // (when present) is authoritative once Admin opens the booking.
  if (status === "pending") return repair?.adminOpenedAt ? 2 : 0;
  if (status === "reviewing") {
    if (!assignmentComplete(repair)) return 3;
    if (!String(repair?.technicianNotes || "").trim()) return 4;
    return 5;
  }
  if (status === "quoted" || status === "rejected") return 6;
  if (status === "approved") return 7;
  if (status === "scheduled") return 8;
  if (status === "in_progress" || status === "waiting_parts") return String(repair?.finalSummary || "").trim() ? 10 : 9;
  if (status === "for_approval") return 11;
  if (status === "ready_for_pickup") return ["paid", "waived"].includes(repair?.quote?.paymentStatus) ? 13 : 12;
  if (status === "completed" || status === "cancelled") return 15;
  return 0;
}

function fallbackProcess(repair) {
  const current = fallbackIndex(repair);
  const closed = ["cancelled", "rejected"].includes(repair?.status);
  return {
    currentStep: FALLBACK_STEPS[current]?.[0] || "pending",
    nextAction: getRepairStatusLabel(repair?.status),
    steps: FALLBACK_STEPS.map(([key, shortLabel, label], index) => ({
      key,
      shortLabel,
      label,
      description: "",
      state: repair?.status === "completed"
        ? index < current ? "completed" : "current"
        : repair?.status === "rejected"
          ? index < 6 ? "completed" : index === 6 ? "closed" : index === 15 ? "current" : "locked"
          : repair?.status === "cancelled"
            ? index === 15 ? "closed" : "locked"
            : index < current ? "completed" : index === current ? "current" : "locked",
      viewable: index <= current,
      editable: index === current && !closed,
      locked: index !== current || closed
    })),
    locks: {}
  };
}

const DISPLAY_STATE = { completed: "completed", current: "current", closed: "closed", locked: "upcoming" };

const TAGLISH_STEP_LABELS = {
  assign: "Sino gagawa?",
  diagnosis: "Ano nakita mo?",
  quote: "Magkano?",
  waiting: "Hintay kay customer",
  schedule: "Kailan gagawin?"
};

export default function RepairProcessWizard({ repair, role = "customer" }) {
  const process = useMemo(() => repair?.process?.steps?.length ? repair.process : fallbackProcess(repair), [repair]);
  if (!repair) return null;
  const steps = process.steps.map((step) => ({ ...step, displayState: DISPLAY_STATE[step.state] || "upcoming" }));
  const current = steps.find((step) => step.state === "current") || steps.find((step) => step.key === process.currentStep) || steps[0];
  const currentIndex = Math.max(0, steps.findIndex((step) => step.key === current?.key));
  const next = steps[currentIndex + 1] || null;
  const completedSteps = steps.filter((step) => step.state === "completed");
  const labelFor = (step) => (step ? TAGLISH_STEP_LABELS[step.key] || step.label || step.shortLabel : "");

  return (
    <section className="fx-card rounded-[24px] p-4" aria-label="Repair progress">
      <p className="fx-eyebrow">Step {currentIndex + 1} of {steps.length}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
        <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${((currentIndex + 1) / steps.length) * 100}%` }} />
      </div>
      <h2 className="mt-2 text-lg font-extrabold text-white">{labelFor(current)}</h2>
      {next ? <p className="mt-0.5 text-sm text-slate-500">Next: {labelFor(next)}</p> : null}
      {completedSteps.length ? (
        <p className="mt-2 truncate text-xs text-slate-400" title={completedSteps.map((step) => step.shortLabel).join(" · ")}>
          Done: {completedSteps.map((step) => step.shortLabel).join(" · ")}
        </p>
      ) : null}
    </section>
  );
}
