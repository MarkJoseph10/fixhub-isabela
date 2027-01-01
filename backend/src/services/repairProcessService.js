// Locked repair process (MJ, Jan 1, 2027).
//
// One server-owned sequence for every booking. The UI wizard only
// mirrors this state; direct API calls cannot skip a step, quietly
// undo a finished step, or edit a locked step. Corrections are still
// possible, but only through the named admin reopen/cancel paths with
// a reason, an irreversible-action confirmation, and audit history.
import { ApiError } from "../utils/ApiError.js";

export const REPAIR_PROCESS_STEPS = [
  ["pending", "Pending", "Pending booking", "New booking is in Pending. Open it to start.", "overview"],
  ["open", "Open", "Open booking", "Admin opens the booking and checks the customer and unit.", "overview"],
  ["accept", "Accept", "Accept booking", "Admin confirms the booking. This decision is recorded in audit history.", "overview"],
  ["assign", "Assign", "Assign technician", "Choose Me (Admin), a technician, or Unassigned. A technician must accept before diagnosis.", "overview"],
  ["diagnosis", "Diagnosis", "Diagnosis", "Check the unit and save the diagnosis before preparing the quote.", "diagnosis"],
  ["quote", "Quote", "Prepare quote", "Send one locked quote after diagnosis.", "payment"],
  ["waiting", "Waiting", "Waiting for customer", "The customer approves or rejects the quote once.", "payment"],
  ["schedule", "Schedule", "Schedule repair", "Confirm the repair schedule after quote approval.", "overview"],
  ["start", "Start", "Start repair", "Start only at the confirmed schedule step.", "overview"],
  ["finish", "Finish", "Finish repair", "Repair the unit, record parts, proof, and the final summary. Waiting for parts stays in this step.", "diagnosis"],
  ["submit", "Submit", "Submit finished work", "Submit the finished work for Admin approval. Submitted work locks until approval or send-back.", "diagnosis"],
  ["approve", "Approve", "Admin approval", "Admin approves the finished work or sends it back with a reason.", "overview"],
  ["payment", "Payment", "Payment", "Settle payment as paid or waived with confirmation. This cannot be undone in place.", "payment"],
  ["claim", "Claim", "Claim release", "Verify the customer claim code and release the unit.", "overview"],
  ["complete", "Complete", "Complete booking", "Payment and claim release complete the booking.", "history"],
  ["archive", "Archive", "Completed archive", "Finished work is read-only unless Admin reopens it with a reason and audit history.", "history"]
].map(([key, shortLabel, label, description, adminTab]) => ({ key, shortLabel, label, description, adminTab }));

export const REPAIR_TERMINAL_STATUSES = new Set(["completed", "cancelled", "rejected"]);
export const REPAIR_ARCHIVED_STATUSES = REPAIR_TERMINAL_STATUSES;

const STATUS_STEP_INDEX = {
  pending: 2,
  reviewing: 3,
  quoted: 6,
  rejected: 6,
  approved: 7,
  scheduled: 8,
  in_progress: 9,
  waiting_parts: 9,
  for_approval: 11,
  ready_for_pickup: 12,
  completed: 15,
  cancelled: 15
};

const STATUS_LABELS = {
  pending: "Pending",
  reviewing: "Reviewing",
  quoted: "Quoted",
  approved: "Approved",
  rejected: "Quote rejected",
  scheduled: "Scheduled",
  in_progress: "In progress",
  waiting_parts: "Waiting parts",
  ready_for_pickup: "Ready for pickup",
  for_approval: "For Admin approval",
  completed: "Completed",
  cancelled: "Cancelled"
};

function text(value = "") {
  return String(value || "").trim();
}

export function repairStatusLabel(status = "") {
  return STATUS_LABELS[text(status).toLowerCase()] || text(status).replaceAll("_", " ") || "Pending";
}

export function repairProcessStepIndex(status = "") {
  const value = text(status).toLowerCase();
  return STATUS_STEP_INDEX[value] ?? 0;
}

export function assignmentDecisionComplete(repair = {}) {
  const assignment = repair.assignment || {};
  if (assignment.assigneeType === "technician") return assignment.responseStatus === "accepted";
  if (assignment.assigneeType === "admin") return true;
  return Boolean(assignment.assignedAt) && assignment.responseStatus !== "declined";
}

export function sequentialStepIndex(repair = {}, role = "customer") {
  const status = text(repair.status || "pending").toLowerCase();
  if (status === "pending") {
    // Progress truth (booking audit gap 9): Open completes only when
    // Admin actually opens the booking (adminOpenedAt). Before that,
    // Admin is still on Pending (list tap = Open) and the customer is
    // waiting at Open; Accept is not current for anyone yet.
    if (repair.adminOpenedAt) return 2; // accept
    return role === "admin" ? 0 : 1; // pending (admin) / open (customer)
  }
  if (status === "reviewing") {
    if (!assignmentDecisionComplete(repair)) return 3; // assign
    if (!text(repair.technicianNotes)) return 4; // diagnosis
    return 5; // quote
  }
  if (["in_progress", "waiting_parts"].includes(status)) {
    return text(repair.finalSummary) ? 10 : 9; // submit after finish summary, else finish
  }
  if (status === "ready_for_pickup") return isPaymentSettled(repair) ? 13 : 12; // claim after payment
  if (["completed", "cancelled", "rejected"].includes(status)) return 15; // archive current/closed
  return repairProcessStepIndex(status);
}

export function quoteTotalOf(repair = {}) {
  const quote = repair.quote || {};
  const total = Number(quote.laborFee || 0) + Number(quote.partsFee || 0) + Number(quote.otherFee || 0);
  return Math.round(total * 100) / 100;
}

export function approvedAmountOf(repair = {}) {
  const quote = repair.quote || {};
  const approved = Number(quote.approvedAmount || 0);
  return Math.round((approved > 0 ? approved : quoteTotalOf(repair)) * 100) / 100;
}

export function isPaymentSettled(repair = {}) {
  return ["paid", "waived"].includes(text(repair.quote?.paymentStatus).toLowerCase());
}

function transitionRule({ from, to, role, repair }) {
  const admin = role === "admin";
  const customer = role === "customer";
  const technician = role === "technician";

  if (from === to) return { kind: "note", label: "Add process note" };

  if (admin) {
    if (from === "pending" && to === "reviewing") return { kind: "advance", label: "Accept booking", irreversible: true };
    if (from === "quoted" && to === "reviewing") {
      return { kind: "reopen", label: "Withdraw quote and reopen review", requiresReason: true, irreversible: true };
    }
    if (["approved", "scheduled"].includes(from) && to === "reviewing") {
      return { kind: "reopen", label: "Reopen quote before repair", requiresReason: true, irreversible: true };
    }
    if (from === "approved" && to === "scheduled") {
      return repair?.scheduledAt
        ? { kind: "advance", label: "Confirm schedule" }
        : null;
    }
    if (from === "scheduled" && to === "in_progress") {
      return { kind: "advance", label: "Start repair", irreversible: true };
    }
    if (from === "in_progress" && to === "waiting_parts") return { kind: "pause", label: "Waiting for parts" };
    if (from === "waiting_parts" && to === "in_progress") return { kind: "resume", label: "Resume repair" };
    if (["in_progress", "waiting_parts"].includes(from) && to === "for_approval") {
      return { kind: "advance", label: "Submit finished work", irreversible: true, requiresSummary: true };
    }
    if (from === "ready_for_pickup" && to === "in_progress") {
      return { kind: "reopen", label: "Reopen repair before pickup", requiresReason: true, irreversible: true };
    }
    if (from === "completed" && to === "in_progress") {
      return { kind: "reopen", label: "Reopen completed booking", requiresReason: true, irreversible: true };
    }
    if (["cancelled", "rejected"].includes(from) && to === "reviewing") {
      return { kind: "reopen", label: "Reopen booking for review", requiresReason: true, irreversible: true };
    }
    if (!REPAIR_TERMINAL_STATUSES.has(from) && to === "cancelled") {
      return { kind: "cancel", label: "Cancel booking", requiresReason: true, irreversible: true };
    }
    return null;
  }

  if (customer) {
    if (["pending", "reviewing", "quoted", "approved", "scheduled"].includes(from) && to === "cancelled") {
      return { kind: "cancel", label: "Cancel booking", requiresReason: true, irreversible: true };
    }
    return null;
  }

  if (technician) {
    if (from === "scheduled" && to === "in_progress") {
      return { kind: "advance", label: "Start repair", irreversible: true };
    }
    if (from === "in_progress" && to === "waiting_parts") return { kind: "pause", label: "Waiting for parts" };
    if (from === "waiting_parts" && to === "in_progress") return { kind: "resume", label: "Resume repair" };
    return null;
  }

  return null;
}

export function allowedRepairTransitions(repair = {}, role = "") {
  const from = text(repair.status || "pending").toLowerCase();
  return Object.keys(STATUS_LABELS)
    .filter((to) => to !== from)
    .map((to) => {
      const rule = transitionRule({ from, to, role, repair });
      return rule ? { status: to, label: rule.label, kind: rule.kind, requiresReason: Boolean(rule.requiresReason), requiresSummary: Boolean(rule.requiresSummary), irreversible: Boolean(rule.irreversible) } : null;
    })
    .filter(Boolean);
}

export function assertRepairStatusTransition({
  repair,
  previousStatus,
  nextStatus,
  role,
  note = "",
  reason = "",
  summary = "",
  confirmIrreversible = false
} = {}) {
  const from = text(previousStatus || repair?.status || "pending").toLowerCase();
  const to = text(nextStatus).toLowerCase();
  const rule = transitionRule({ from, to, role, repair: repair || { status: from } });

  if (!rule) {
    if (from === "quoted" && ["approved", "rejected"].includes(to)) {
      throw new ApiError(409, "Only the customer can approve or reject the locked quote.");
    }
    if (to === "quoted") {
      throw new ApiError(409, "Send the quote from the Quote step. Status cannot skip to Quoted.");
    }
    if (to === "completed") {
      throw new ApiError(409, "Completion is locked to payment settlement plus claim-code release.");
    }
    if (from === "approved" && to === "in_progress") {
      throw new ApiError(409, "Schedule step is not finished. Confirm the schedule first, then start repair.");
    }
    if (["in_progress", "waiting_parts"].includes(from) && to === "ready_for_pickup") {
      throw new ApiError(409, "Submit finished work first. Admin approval opens Payment; ready cannot skip Submit/Approve.");
    }
    if (from === "for_approval") {
      throw new ApiError(409, "This job is locked for Admin final approval. Approve it or send it back with a note.");
    }
    throw new ApiError(
      409,
      `Locked process: ${repairStatusLabel(from)} cannot move directly to ${repairStatusLabel(to)}. Finish the current step first; corrections need the Admin reopen path.`
    );
  }

  const cleanReason = text(reason || note);
  if (rule.requiresReason && !cleanReason) {
    throw new ApiError(400, "Add a reason. Locked steps cannot be cancelled or reopened without one.");
  }
  if (rule.requiresSummary && !text(summary || note || repair?.finalSummary)) {
    throw new ApiError(400, "Add a completion summary before marking the unit ready for pickup.");
  }
  if (rule.irreversible && confirmIrreversible !== true) {
    throw new ApiError(400, "Confirm the summary first. This locked step cannot be undone with a normal back/edit action.");
  }
  if (to === "cancelled" && repair?.quote?.paymentStatus === "paid") {
    throw new ApiError(409, "Payment is already locked as paid. Record the refund/settlement with the customer before cancelling this booking.");
  }
  if (from === "ready_for_pickup" && to === "in_progress" && repair?.finalApproval?.payoutStatus === "paid") {
    throw new ApiError(409, "Technician payout is already paid and locked. Reopen only after Admin records how the payout will be handled.");
  }

  return {
    ...rule,
    fromStatus: from,
    toStatus: to,
    reason: cleanReason,
    summary: text(summary || note)
  };
}

// Backward-compatible name used by the older terminal-only guard test.
// New callers should pass repair + confirmation fields for full checks.
export function assertRepairTransition({ previousStatus, nextStatus, role, note, repair, reason, summary, confirmIrreversible } = {}) {
  return assertRepairStatusTransition({
    repair: repair || { status: previousStatus },
    previousStatus,
    nextStatus,
    role,
    note,
    reason,
    summary,
    // The old helper only proved terminal reopen needs a note. Keep
    // that unit contract while real endpoints pass explicit confirm.
    confirmIrreversible: confirmIrreversible === undefined ? true : confirmIrreversible
  });
}

const ACTION_RULES = {
  booking_edit: { statuses: [], message: "Submitted booking details are locked. Message FixHub for a correction; Admin records it in chat/audit." },
  quote_prepare: { statuses: ["reviewing"], message: "Quote is locked until Accept, Assign, and Diagnosis are finished. An approved or pending quote cannot be edited in place." },
  quote_respond: { statuses: ["quoted"], message: "Quote decision is locked. It can be answered once, only while the quote is waiting for the customer." },
  schedule_manage: { statuses: ["approved", "scheduled"], message: "Scheduling is locked until the customer approves the quote, and locks again once repair starts." },
  slot_offer: { statuses: ["approved", "scheduled"], message: "Repair slots can only be offered after quote approval and before repair starts." },
  slot_book: { statuses: ["approved"], message: "Schedule booking is locked until the quote is approved." },
  diagnosis_edit: { statuses: ["reviewing", "in_progress", "waiting_parts"], message: "Diagnosis/findings are locked outside Review and Repair. Back-view is read-only." },
  parts_manage: { statuses: ["approved", "scheduled", "in_progress", "waiting_parts"], message: "Parts are locked outside Schedule/Repair. Ready, completed, and cancelled records are read-only." },
  payment_manage: { statuses: ["ready_for_pickup"], message: "Final payment is locked until the unit is ready for pickup." },
  costing_manage: { statuses: ["reviewing", "quoted", "approved", "scheduled", "in_progress", "waiting_parts", "for_approval", "ready_for_pickup"], message: "Costing is locked in the archive. Reopen the booking with a reason before changing money records." },
  warranty_set: { statuses: ["ready_for_pickup"], message: "Warranty dates are locked until payment/pickup. Completed warranty claims use the claim-status path." },
  public_info: { statuses: ["pending", "reviewing", "quoted", "approved", "scheduled", "in_progress", "waiting_parts", "for_approval", "ready_for_pickup"], message: "Archived bookings are read-only. Reopen with a reason before changing tracking details." },
  assignment_manage: { statuses: ["reviewing", "quoted", "approved", "scheduled", "in_progress", "waiting_parts"], message: "Assignment opens after Admin accepts the booking and locks once work is for Admin approval, ready, completed, or cancelled." },
  technician_submit: { statuses: ["in_progress", "waiting_parts"], message: "Technician submit is locked until repair has started. Quote approval and schedule cannot be skipped." }
};

export function assertRepairProcessAction(repair = {}, action = "") {
  const rule = ACTION_RULES[action];
  if (!rule) throw new ApiError(500, `Unknown repair process action: ${action}`);
  const status = text(repair.status || "pending").toLowerCase();
  if (!rule.statuses.includes(status)) throw new ApiError(409, rule.message);
  if (action === "diagnosis_edit" && status === "reviewing" && !assignmentDecisionComplete(repair)) {
    throw new ApiError(409, "Assign step is not finished. Choose Me (Admin), Unassigned, or wait for the technician to accept before diagnosis.");
  }
  if (action === "quote_prepare" && !assignmentDecisionComplete(repair)) {
    throw new ApiError(409, "Assign step is not finished. Diagnosis and quote stay hidden until assignment is decided.");
  }
  return true;
}

export function assertAttachmentProcess(repair = {}, category = "", role = "") {
  const status = text(repair.status || "pending").toLowerCase();
  const kind = text(category).toLowerCase();
  const allowed = {
    reported_issue: role === "customer" ? ["pending", "reviewing"] : ["pending", "reviewing"],
    before_repair: ["pending", "reviewing", "approved", "scheduled", "in_progress", "waiting_parts"],
    diagnosis: ["reviewing", "in_progress", "waiting_parts", "for_approval"],
    after_repair: ["in_progress", "waiting_parts", "for_approval", "ready_for_pickup"],
    proof_of_completion: ["in_progress", "waiting_parts", "for_approval", "ready_for_pickup"]
  }[kind] || [];
  if (!allowed.includes(status)) {
    throw new ApiError(409, `Uploads for ${kind.replaceAll("_", " ")} are locked at the ${repairStatusLabel(status)} step. Earlier media stays viewable; use chat for a correction.`);
  }
  return true;
}

export function validatePaymentTransition({
  repair = {},
  paymentStatus,
  paymentMethod = "",
  paymentReference = "",
  reason = "",
  confirmIrreversible = false
} = {}) {
  assertRepairProcessAction(repair, "payment_manage");
  const from = text(repair.quote?.paymentStatus || "unpaid").toLowerCase();
  const to = text(paymentStatus || from).toLowerCase();
  if (!["unpaid", "pending", "paid", "waived"].includes(to)) {
    throw new ApiError(400, "Payment status must be unpaid, pending, paid, or waived.");
  }
  if (from === to && ["paid", "waived"].includes(from)) {
    return { from, to, locked: true };
  }
  if (["paid", "waived"].includes(from)) {
    throw new ApiError(409, `Payment is locked as ${from}. It cannot be changed back to ${to}.`);
  }
  const allowed = {
    unpaid: ["unpaid", "pending", "paid", "waived"],
    pending: ["pending", "paid", "waived", "unpaid"]
  }[from] || [];
  if (!allowed.includes(to)) throw new ApiError(409, `Payment cannot move from ${from} to ${to}.`);
  if (from === "pending" && to === "unpaid" && !text(reason)) {
    throw new ApiError(400, "Add a reason before moving a pending payment back to unpaid.");
  }
  if (to === "paid") {
    const method = text(paymentMethod || repair.quote?.paymentMethod).toLowerCase();
    if (!method) throw new ApiError(400, "Choose the payment method before locking payment as paid.");
    if (!["cash"].includes(method) && !text(paymentReference || repair.quote?.paymentReference)) {
      throw new ApiError(400, "Add the payment reference before locking a non-cash payment as paid.");
    }
    if (confirmIrreversible !== true) {
      throw new ApiError(400, "Confirm the payment summary first. Paid is locked and cannot be undone normally.");
    }
  }
  if (to === "waived") {
    if (!text(reason) && !text(repair.quote?.freeReason)) throw new ApiError(400, "Add a reason before waiving payment.");
    if (confirmIrreversible !== true) {
      throw new ApiError(400, "Confirm the waiver summary first. Waived payment is locked.");
    }
  }
  return { from, to, locked: ["paid", "waived"].includes(to) };
}

export function processLocks(repair = {}) {
  const status = text(repair.status || "pending").toLowerCase();
  const archived = REPAIR_TERMINAL_STATUSES.has(status);
  return {
    bookingLocked: true,
    quoteEditLocked: status !== "reviewing",
    quoteDecisionLocked: status !== "quoted" || repair.quote?.status !== "pending_customer",
    scheduleLocked: !["approved", "scheduled"].includes(status),
    diagnosisLocked: !["reviewing", "in_progress", "waiting_parts"].includes(status),
    partsLocked: !["approved", "scheduled", "in_progress", "waiting_parts"].includes(status),
    paymentLocked: status !== "ready_for_pickup" || isPaymentSettled(repair),
    paymentSettled: isPaymentSettled(repair),
    assignmentLocked: !["reviewing", "quoted", "approved", "scheduled", "in_progress", "waiting_parts"].includes(status),
    archiveLocked: archived,
    customerSubmitLocked: true,
    customerQuoteLocked: status !== "quoted",
    customerPaymentLocked: true,
    // UI aliases (same server truth, shorter names in panels).
    publicInfo: archived,
    parts: !["approved", "scheduled", "in_progress", "waiting_parts"].includes(status),
    warranty: status !== "ready_for_pickup",
    assignment: !["reviewing", "quoted", "approved", "scheduled", "in_progress", "waiting_parts"].includes(status),
    quotePrepare: status !== "reviewing",
    quoteRespond: status !== "quoted" || repair.quote?.status !== "pending_customer",
    schedule: !["approved", "scheduled"].includes(status),
    payment: status !== "ready_for_pickup" || isPaymentSettled(repair)
  };
}

function nextActionFor(repair = {}, role = "") {
  const status = text(repair.status || "pending").toLowerCase();
  const step = REPAIR_PROCESS_STEPS[sequentialStepIndex(repair, role)]?.key || "pending";
  const assignedTech = repair.assignment?.assigneeType === "technician" && repair.assignment?.responseStatus === "accepted";
  if (role === "admin") {
    const byStep = {
      pending: "Open booking",
      open: "Open booking",
      accept: "Accept booking",
      assign: repair.assignment?.responseStatus === "pending" ? "Waiting for technician to accept assignment" : "Assign technician",
      diagnosis: "Save diagnosis",
      quote: "Send quote",
      waiting: "Waiting for customer quote decision",
      schedule: "Confirm schedule",
      start: "Start repair",
      finish: status === "waiting_parts" ? "Resume repair when parts arrive" : "Finish repair",
      submit: assignedTech ? "Waiting for technician to submit finished work" : "Submit finished work",
      approve: "Approve finished work",
      payment: "Settle payment",
      claim: "Verify claim code",
      complete: "Complete booking",
      archive: status === "completed" ? "Completed archive — read-only" : status === "rejected" ? "Quote rejected archive — read-only" : "Cancelled archive — read-only"
    };
    return byStep[step] || "Review booking";
  }
  if (role === "technician") {
    if (repair.assignment?.responseStatus === "pending") return "Accept or decline assignment";
    const byStep = {
      pending: "Waiting for Admin to open booking",
      open: "Waiting for Admin to open booking",
      accept: "Waiting for Admin to accept booking",
      assign: "Waiting for assignment",
      diagnosis: "Diagnosis step",
      quote: "Waiting for quote",
      waiting: "Waiting for customer quote decision",
      schedule: "Waiting for schedule confirmation",
      start: "Start repair",
      finish: status === "waiting_parts" ? "Resume repair when parts arrive" : "Finish repair",
      submit: "Submit finished work",
      approve: "Waiting for Admin approval",
      payment: "Admin handles payment",
      claim: "Admin handles claim release",
      complete: "Completed",
      archive: status === "completed" ? "Completed archive" : status === "rejected" ? "Quote rejected archive" : "Cancelled archive"
    };
    return byStep[step] || "View assigned job";
  }
  const byStep = {
    pending: "Booking submitted",
    open: "FixHub will open your booking",
    accept: "Waiting for FixHub to accept your booking",
    assign: "FixHub is assigning your repair",
    diagnosis: "FixHub is diagnosing your unit",
    quote: "FixHub is preparing your quote",
    waiting: "Approve or reject the quote once",
    schedule: "Choose or confirm your repair schedule",
    start: "Schedule confirmed — repair starts next",
    finish: status === "waiting_parts" ? "Waiting for parts" : "Repair in progress",
    submit: "Finished work is being submitted for Admin approval",
    approve: "Admin is checking finished work",
    payment: "Payment is settled at pickup; claim code unlocks after payment",
    claim: "Show your claim code at pickup",
    complete: "Completed",
    archive: status === "completed" ? "Completed archive" : status === "rejected" ? "Quote rejected archive" : "Cancelled archive"
  };
  return byStep[step] || "View booking";
}

export function buildRepairProcess(repair = {}, role = "customer") {
  const status = text(repair.status || "pending").toLowerCase();
  const currentIndex = sequentialStepIndex(repair, role);
  const closed = ["cancelled", "rejected"].includes(status);
  const steps = REPAIR_PROCESS_STEPS.map((step, index) => {
    let state = "locked";
    if (status === "completed") state = index < currentIndex ? "completed" : "current";
    else if (status === "rejected") state = index < 6 ? "completed" : index === 6 ? "closed" : index === 15 ? "current" : "locked";
    else if (status === "cancelled") state = index === 15 ? "closed" : "locked";
    else if (index < currentIndex) state = "completed";
    else if (index === currentIndex) state = "current";
    return {
      key: step.key,
      label: step.label,
      shortLabel: step.shortLabel,
      description: step.description,
      adminTab: step.adminTab,
      state,
      viewable: state === "completed" || state === "current" || state === "closed",
      editable: state === "current" && !closed,
      locked: state !== "current" || closed
    };
  });
  return {
    version: 2,
    sequential: true,
    status,
    statusLabel: repairStatusLabel(status),
    currentStep: REPAIR_PROCESS_STEPS[currentIndex]?.key || "pending",
    currentStepIndex: currentIndex,
    closed,
    archived: REPAIR_TERMINAL_STATUSES.has(status),
    nextAction: nextActionFor(repair, role),
    steps,
    locks: processLocks(repair),
    allowedTransitions: allowedRepairTransitions(repair, role),
    history: role === "admin"
      ? (repair.processHistory || []).map((entry) => ({
          action: entry.action || "",
          fromStatus: entry.fromStatus || "",
          toStatus: entry.toStatus || "",
          step: entry.step || "",
          reason: entry.reason || "",
          summary: entry.summary || "",
          actorName: entry.actorName || "",
          actorRole: entry.actorRole || "system",
          irreversible: Boolean(entry.irreversible),
          createdAt: entry.createdAt || null
        }))
      : []
  };
}

export function appendRepairProcessHistory(repair, actor, {
  action,
  fromStatus = "",
  toStatus = repair?.status || "",
  reason = "",
  summary = "",
  irreversible = false
} = {}) {
  if (!repair) return;
  const stepIndex = sequentialStepIndex({ ...(repair || {}), status: toStatus }, actor?.role || "customer");
  repair.processHistory = [
    ...(repair.processHistory || []),
    {
      action: text(action) || "process_updated",
      fromStatus: text(fromStatus),
      toStatus: text(toStatus),
      step: REPAIR_PROCESS_STEPS[stepIndex]?.key || "archive",
      reason: text(reason),
      summary: text(summary),
      actorUser: actor?._id || null,
      actorName: actor?.name || actor?.email || "System",
      actorRole: actor?.role || "system",
      irreversible: Boolean(irreversible),
      createdAt: new Date()
    }
  ];
}
