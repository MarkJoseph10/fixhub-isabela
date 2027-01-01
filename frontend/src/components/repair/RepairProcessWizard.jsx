import { useEffect, useMemo, useRef, useState } from "react";
import { Ban, CheckCircle2, ChevronDown, Circle, CircleDot } from "lucide-react";
import { formatRepairDateTime, getRepairStatusLabel } from "../../utils/repairs";
import { peso } from "../../utils/commerce";

// Sequential repair flow (MJ, Jan 1, 2027): Pending -> Open -> Accept
// -> Assign -> Diagnosis -> Quote -> Waiting -> Schedule -> Start ->
// Finish -> Submit -> Approve -> Payment -> Claim -> Complete ->
// Archive. Progress shows every step minimized. Only the current
// screen is rendered by the workspace; future steps are labels in the
// progress indicator only, and completed steps stay minimized until
// Admin/customer/technician expands the summary. No feature removed:
// chat, archives, correction with reason, and audit history remain in
// minimized tools on the current screen.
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
  if (status === "pending") return 2;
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

function assignedLabel(repair) {
  const assignment = repair?.assignment || {};
  if (assignment.assigneeType === "technician") {
    return `${assignment.technician?.name || "Technician"}${assignment.responseStatus === "pending" ? " (waiting to accept)" : assignment.responseStatus === "accepted" ? " (accepted)" : ""}`;
  }
  if (assignment.assigneeType === "admin") return "Me (Admin)";
  return assignment.assignedAt ? "Unassigned (Admin queue)" : "Not assigned yet";
}

function stepSummary(stepKey, repair) {
  const quoteTotal = Number(repair?.quote?.approvedAmount || repair?.quote?.total || 0);
  const device = [repair?.device?.brand, repair?.device?.model || repair?.device?.type].filter(Boolean).join(" ") || "Not set";
  switch (stepKey) {
    case "pending":
    case "open":
      return [["Request", repair?.requestNumber || "Not set"], ["Customer", repair?.customerName || repair?.customer?.name || "Customer"], ["Device", device], ["Issue", repair?.issueDescription || "No issue saved"]];
    case "accept":
      return [["Booking", repair?.bookingConfirmationStatus || "unconfirmed"], ["Status", getRepairStatusLabel(repair?.status)], ["Preferred time", repair?.preferredScheduleAt ? formatRepairDateTime(repair.preferredScheduleAt) : "Not set"]];
    case "assign":
      return [["Assigned", assignedLabel(repair)], ["Deadline", repair?.assignment?.deadlineAt ? formatRepairDateTime(repair.assignment.deadlineAt) : "Not set"]];
    case "diagnosis":
      return [["Diagnosis", repair?.technicianNotes || "No diagnosis saved yet"], ["Device", device]];
    case "quote":
    case "waiting":
      return [["Quote status", repair?.quote?.status || "none"], ["Total", peso(quoteTotal)], ["Labor / parts / other", `${peso(repair?.quote?.laborFee || 0)} / ${peso(repair?.quote?.partsFee || 0)} / ${peso(repair?.quote?.otherFee || 0)}`], ["Customer decision", repair?.quote?.customerRespondedAt ? formatRepairDateTime(repair.quote.customerRespondedAt) : "Waiting"]];
    case "schedule":
    case "start":
      return [["Schedule", repair?.scheduledAt ? formatRepairDateTime(repair.scheduledAt) : "Not scheduled yet"], ["Schedule note", repair?.scheduleNotes || "No note"], ["Slots", `${(repair?.availableSlots || []).length} saved slot(s)`]];
    case "finish":
      return [["Repair status", getRepairStatusLabel(repair?.status)], ["Final summary", repair?.finalSummary || "No final summary yet"], ["Parts used", `${(repair?.partsUsed || []).length} part record(s)`]];
    case "submit":
      return [["Submitted", repair?.finalApproval?.submittedAt ? formatRepairDateTime(repair.finalApproval.submittedAt) : "Not submitted yet"], ["Work notes", repair?.finalApproval?.workNotes || repair?.finalSummary || "No work notes yet"]];
    case "approve":
      return [["Approval", repair?.finalApproval?.status || "none"], ["Reviewed", repair?.finalApproval?.reviewedAt ? formatRepairDateTime(repair.finalApproval.reviewedAt) : "Waiting"], ["Earnings", repair?.finalApproval?.status === "approved" ? `Technician ${peso(repair.finalApproval.technicianShare || 0)} · FixHub ${peso(repair.finalApproval.fixhubShare || 0)}` : "Not approved yet"]];
    case "payment":
      return [["Amount due", peso(quoteTotal)], ["Payment", repair?.quote?.paymentStatus || "unpaid"], ["Method", repair?.quote?.paymentMethod || "Not set"], ["Reference", repair?.quote?.paymentReference || "Not set"]];
    case "claim":
      return [["Payment", repair?.quote?.paymentStatus || "unpaid"], ["Claim code", repair?.claim?.otp ? "Shown to customer" : repair?.claim?.hasOtp ? "Appears after payment is settled" : "Not generated yet"], ["Picked up", repair?.pickedUpAt ? formatRepairDateTime(repair.pickedUpAt) : "Not yet"]];
    case "complete":
    case "archive":
      return [["Completed", repair?.completedAt ? formatRepairDateTime(repair.completedAt) : "Not completed yet"], ["Payment", repair?.quote?.paymentStatus || "unpaid"], ["Warranty until", repair?.warranty?.expiresAt ? formatRepairDateTime(repair.warranty.expiresAt) : "Not set"], ["Rating", repair?.rating?.createdAt ? `${repair.rating.rating}/5` : "Not rated yet"]];
    default:
      return [["Status", getRepairStatusLabel(repair?.status)]];
  }
}

const DISPLAY_STATE = { completed: "completed", current: "current", closed: "closed", locked: "upcoming" };

export default function RepairProcessWizard({ repair, role = "customer" }) {
  const process = useMemo(() => repair?.process?.steps?.length ? repair.process : fallbackProcess(repair), [repair]);
  const [showCompleted, setShowCompleted] = useState(false);
  const currentRef = useRef(null);

  useEffect(() => {
    setShowCompleted(false);
  }, [repair?._id, repair?.status, process.currentStep]);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [process.currentStep]);

  if (!repair) return null;
  const steps = process.steps.map((step) => ({ ...step, displayState: DISPLAY_STATE[step.state] || "upcoming" }));
  const current = steps.find((step) => step.state === "current") || steps.find((step) => step.key === process.currentStep) || steps[0];
  const completedSteps = steps.filter((step) => step.state === "completed");
  const currentIndex = steps.findIndex((step) => step.key === current?.key);

  return (
    <section className="fx-card rounded-[24px] p-4" aria-label="Repair progress">
      <div className="min-w-0">
        <p className="fx-eyebrow">Repair progress · Step {currentIndex + 1} of {steps.length}</p>
        <h2 className="mt-1 text-lg font-extrabold text-white">Now: {current?.label}</h2>
        <p className="mt-1 text-sm text-slate-300">
          Next: <strong className="text-white">{process.nextAction}</strong>
        </p>
      </div>

      <ol className="mt-4 flex gap-1.5 overflow-x-auto pb-1" aria-label="Repair steps progress">
        {steps.map((step, index) => {
          const Icon = step.displayState === "completed" ? CheckCircle2 : step.displayState === "closed" ? Ban : step.displayState === "current" ? CircleDot : Circle;
          return (
            <li
              key={step.key}
              ref={step.displayState === "current" ? currentRef : undefined}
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
              <span>{index + 1}. {step.shortLabel}</span>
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
            <span className="min-w-0 truncate">Completed: {completedSteps.map((step) => step.shortLabel).join(" · ")}</span>
            <ChevronDown size={16} className={showCompleted ? "shrink-0 rotate-180 transition" : "shrink-0 transition"} />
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
              <p className="text-xs leading-5 text-slate-400">Completed steps stay saved as summary. Corrections go through Admin with a reason and audit history; finished decisions are not undone in place.</p>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 rounded-[20px] border border-white/10 bg-slate-950/30 p-4" aria-live="polite">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Current step</p>
        <h3 className="mt-1 font-extrabold text-white">{current?.label}</h3>
        {current?.description ? <p className="mt-1 text-sm leading-6 text-slate-300">{current.description}</p> : null}
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          {stepSummary(current?.key, repair).map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-white/10 bg-white/5 p-3">
              <dt className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">{label}</dt>
              <dd className="mt-1 break-words text-sm font-semibold text-white">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-xs leading-5 text-slate-400">Future steps stay hidden until this step is finished. {role === "admin" ? "Use the main button below to finish this screen." : "FixHub will move this booking one step at a time."}</p>
      </div>
    </section>
  );
}
