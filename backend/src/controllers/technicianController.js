// Technician assignment Phase 1 (MJ Jan 1, 2027).
// Admin creates/invites technicians and is the ONLY role that assigns.
// A technician sees only jobs assigned to them, accepts/declines,
// updates status, chats on the assigned job, uploads proof, and sees
// own earnings. Admin final approval completes the job and records
// commission/payout. No technician is required: Me (Admin) and
// Unassigned keep the solo workflow working.
import { Conversation } from "../models/Conversation.js";
import { RepairRequest } from "../models/RepairRequest.js";
import { User } from "../models/User.js";
import { recordActivity } from "../services/activityLogService.js";
import { createNotifications } from "../services/notificationService.js";
import {
  ACTIVE_ASSIGNMENT_STATUSES,
  assignmentEligibility,
  computeCommission,
  createInviteToken,
  hashInviteToken,
  normalizeSkills,
  serializeTechnician
} from "../services/technicianService.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { isValidEmail } from "../utils/validators.js";
import { serializeRepairRequest } from "./repairController.js";
import {
  appendRepairProcessHistory,
  assertRepairProcessAction,
  isPaymentSettled
} from "../services/repairProcessService.js";

const trim = (v = "") => String(v || "").trim();
const toDate = (v) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

async function activeJobCount(technicianId, excludeRepairId = null) {
  const rows = await RepairRequest.find({
    "assignment.technician": technicianId,
    "assignment.responseStatus": { $in: ["pending", "accepted"] },
    status: { $in: ACTIVE_ASSIGNMENT_STATUSES }
  }).select("_id");
  return rows.filter((r) => String(r._id) !== String(excludeRepairId || "")).length;
}

async function loadRepair(id) {
  if (!id) return null;
  return RepairRequest.findById(id).populate([
    { path: "customer", select: "name email avatar phone role" },
    { path: "assignment.technician", select: "name email avatar phone role technicianProfile" },
    { path: "assignment.assignedBy", select: "name email role" },
    { path: "assignedBy", select: "name email role" }
  ]);
}

function pushHistory(repair, actor, action, note = "") {
  const a = repair.assignment || {};
  const tech = a.technician;
  repair.assignment.history = [
    ...(a.history || []),
    {
      action,
      assigneeType: a.assigneeType || "unassigned",
      technician: tech?._id || tech || null,
      technicianName: tech?.name || "",
      actorUser: actor?._id || null,
      actorName: actor?.name || actor?.email || "System",
      actorRole: actor?.role || "system",
      note,
      createdAt: new Date()
    }
  ];
  repair.auditTrail = [
    ...(repair.auditTrail || []),
    {
      action: `technician_${action}`,
      title: `Assignment: ${action.replaceAll("_", " ")}`,
      message: note || action.replaceAll("_", " "),
      actorUser: actor?._id || null,
      actorName: actor?.name || actor?.email || "System",
      actorRole: actor?.role || "system",
      metadata: { assigneeType: a.assigneeType || "unassigned", technicianId: String(tech?._id || tech || "") },
      createdAt: new Date()
    }
  ];
}

async function syncConversationTechnician(repair) {
  const techId =
    repair.assignment?.assigneeType === "technician" &&
    ["pending", "accepted"].includes(repair.assignment?.responseStatus)
      ? repair.assignment.technician?._id || repair.assignment.technician
      : null;
  await Conversation.updateMany({ repairRequest: repair._id }, { $set: { technician: techId || null } });
}

async function notify({ repair, actor, userId, role, title, message, link }) {
  await createNotifications({
    recipients: [{ ...(userId ? { userId } : { role }), title, message, link, data: { repairId: repair?._id, requestNumber: repair?.requestNumber } }],
    type: "technician_assignment",
    title,
    message,
    link,
    createdBy: actor?._id || null,
    data: { repairId: repair?._id, requestNumber: repair?.requestNumber }
  }).catch(() => {});
}

function validateProfileInput(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.skills !== undefined) out.skills = normalizeSkills(body.skills);
  if (body.availability !== undefined) {
    if (!["available", "busy", "off"].includes(body.availability)) throw new ApiError(400, "Availability must be available, busy, or off.");
    out.availability = body.availability;
  }
  if (body.maxActiveJobs !== undefined) {
    if (body.maxActiveJobs === null || body.maxActiveJobs === "") out.maxActiveJobs = null;
    else {
      const cap = Number(body.maxActiveJobs);
      if (!Number.isInteger(cap) || cap < 0 || cap > 100) throw new ApiError(400, "Max active jobs must be a whole number from 0 to 100, or blank for no cap.");
      out.maxActiveJobs = cap;
    }
  }
  if (body.commissionType !== undefined) {
    if (!["percent", "fixed"].includes(body.commissionType)) throw new ApiError(400, "Commission type must be percent or fixed.");
    out.commissionType = body.commissionType;
  }
  if (body.commissionValue !== undefined) {
    const value = Number(body.commissionValue);
    if (!Number.isFinite(value) || value < 0) throw new ApiError(400, "Commission value cannot be negative.");
    if ((body.commissionType || "percent") === "percent" && value > 100) throw new ApiError(400, "Percent commission cannot be over 100.");
    out.commissionValue = value;
  }
  return out;
}

// ---------- Admin: technician accounts ----------
export const listTechniciansAdmin = asyncHandler(async (req, res) => {
  const repair = req.query.repairId ? await loadRepair(req.query.repairId) : null;
  const technicians = await User.find({ role: "technician" }).select("-password").sort({ name: 1 });
  const rows = [];
  for (const tech of technicians) {
    rows.push(serializeTechnician(tech, { activeJobs: await activeJobCount(tech._id, repair?._id), repair, adminView: true }));
  }
  rows.sort((a, b) =>
    Number(b.canAssign) - Number(a.canAssign) ||
    b.skillMatch - a.skillMatch ||
    (a.availability === "available" ? 0 : 1) - (b.availability === "available" ? 0 : 1) ||
    a.activeJobs - b.activeJobs ||
    a.name.localeCompare(b.name)
  );
  res.json({ technicians: rows });
});

export const createTechnicianAdmin = asyncHandler(async (req, res) => {
  const name = trim(req.body.name);
  const email = trim(req.body.email).toLowerCase();
  if (!name) throw new ApiError(400, "Technician name is required.");
  if (!isValidEmail(email)) throw new ApiError(400, "A valid technician email is required.");
  const existing = await User.findOne({ email });
  if (existing) throw new ApiError(409, "That email already has a FixHub account. Use another email for the technician.");
  const profile = validateProfileInput(req.body);
  const password = trim(req.body.password);
  const invite = !password;
  let inviteToken = "";
  if (password && !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(password)) {
    throw new ApiError(400, "Temporary password must be at least 8 characters with uppercase, lowercase, and a number.");
  }
  if (invite) inviteToken = createInviteToken();
  const parts = name.split(/\s+/);
  const tech = await User.create({
    name,
    firstName: parts[0] || "",
    lastName: parts.slice(1).join(" "),
    email,
    phone: trim(req.body.phone),
    role: "technician",
    password: password || undefined,
    technicianProfile: {
      availability: "off",
      ...profile,
      isActive: true,
      inviteTokenHash: invite ? hashInviteToken(inviteToken) : "",
      inviteExpiresAt: invite ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) : null,
      invitedAt: invite ? new Date() : null
    }
  });
  await recordActivity({
    actor: req.user, action: "technician_created", title: "Technician account created",
    message: `Admin ${invite ? "invited" : "created"} technician ${name}.`,
    category: "technician", subjectType: "user", subjectId: String(tech._id), severity: "info", link: "/admin/technicians"
  }).catch(() => {});
  res.status(201).json({
    message: invite ? "Technician invited. Share the invite link with them; it expires in 7 days." : "Technician account created.",
    technician: serializeTechnician(tech, { adminView: true }),
    // Shown once to admin only; only the hash is stored.
    inviteToken: invite ? inviteToken : "",
    invitePath: invite ? `/technician-invite?token=${inviteToken}` : ""
  });
});

export const acceptTechnicianInvite = asyncHandler(async (req, res) => {
  const token = trim(req.body.token);
  const password = String(req.body.password || "");
  if (!token) throw new ApiError(400, "Invite token is required.");
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(password)) {
    throw new ApiError(400, "Password must be at least 8 characters and include uppercase, lowercase, and a number.");
  }
  const tech = await User.findOne({ role: "technician", "technicianProfile.inviteTokenHash": hashInviteToken(token) });
  if (!tech || !tech.technicianProfile?.inviteExpiresAt || new Date(tech.technicianProfile.inviteExpiresAt) < new Date()) {
    throw new ApiError(400, "This invite link is expired or already used. Ask Admin for a new invite.");
  }
  if (tech.technicianProfile.isActive === false) throw new ApiError(403, "This technician account is deactivated.");
  tech.password = password;
  tech.technicianProfile = {
    ...(tech.technicianProfile || {}),
    inviteTokenHash: "",
    inviteExpiresAt: null,
    inviteAcceptedAt: new Date(),
    availability: tech.technicianProfile.availability || "off"
  };
  await tech.save();
  res.json({ message: "Technician account ready. Sign in with your email and new password." });
});

export const updateTechnicianAdmin = asyncHandler(async (req, res) => {
  const tech = await User.findOne({ _id: req.params.id, role: "technician" }).select("-password");
  if (!tech) throw new ApiError(404, "Technician not found.");
  const profile = validateProfileInput(req.body, { partial: true });
  tech.technicianProfile = { ...(tech.technicianProfile || {}), ...profile };
  if (req.body.name !== undefined && trim(req.body.name)) tech.name = trim(req.body.name);
  if (req.body.phone !== undefined) tech.phone = trim(req.body.phone);
  await tech.save();
  await recordActivity({
    actor: req.user, action: "technician_updated", title: "Technician updated",
    message: `Admin updated technician ${tech.name} (skills/availability/cap/commission).`,
    category: "technician", subjectType: "user", subjectId: String(tech._id), severity: "info", link: "/admin/technicians"
  }).catch(() => {});
  res.json({ message: "Technician saved.", technician: serializeTechnician(tech, { activeJobs: await activeJobCount(tech._id), adminView: true }) });
});

export const deactivateTechnicianAdmin = asyncHandler(async (req, res) => {
  const tech = await User.findOne({ _id: req.params.id, role: "technician" }).select("-password");
  if (!tech) throw new ApiError(404, "Technician not found.");
  const reactivate = req.body.reactivate === true;
  tech.technicianProfile = {
    ...(tech.technicianProfile || {}),
    isActive: reactivate,
    deactivatedAt: reactivate ? null : new Date(),
    deactivationReason: reactivate ? "" : trim(req.body.reason),
    availability: reactivate ? tech.technicianProfile.availability || "off" : "off"
  };
  tech.tokenVersion = Number(tech.tokenVersion || 0) + 1; // kill live sessions
  await tech.save();
  const openJobs = await RepairRequest.find({
    "assignment.technician": tech._id,
    "assignment.responseStatus": { $in: ["pending", "accepted"] },
    status: { $in: ACTIVE_ASSIGNMENT_STATUSES }
  }).select("requestNumber status");
  await recordActivity({
    actor: req.user, action: reactivate ? "technician_reactivated" : "technician_deactivated",
    title: reactivate ? "Technician reactivated" : "Technician deactivated",
    message: `${tech.name} ${reactivate ? "can sign in again" : "can no longer sign in"}. ${openJobs.length} open assigned job(s) need Admin review/reassign.`,
    category: "technician", subjectType: "user", subjectId: String(tech._id), severity: "warning", link: "/admin/technicians"
  }).catch(() => {});
  res.json({
    message: reactivate ? "Technician reactivated." : "Technician deactivated. Reassign their open jobs from Pending bookings.",
    technician: serializeTechnician(tech, { adminView: true }),
    openJobs: openJobs.map((j) => ({ _id: j._id, requestNumber: j.requestNumber, status: j.status }))
  });
});

// ---------- Admin: assign / reassign ----------
export const assignTechnicianAdmin = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  if (!repair) throw new ApiError(404, "Repair request not found.");
  assertRepairProcessAction(repair, "assignment_manage");
  const assigneeType = trim(req.body.assigneeType || "unassigned");
  if (!["unassigned", "admin", "technician"].includes(assigneeType)) throw new ApiError(400, "Choose Me (Admin), Technician, or Unassigned.");
  const previousTechId = repair.assignment?.technician?._id || repair.assignment?.technician || null;
  const previousAssigneeType = repair.assignment?.assigneeType || "unassigned";
  const nextTechId = assigneeType === "technician" ? trim(req.body.technicianId) : "";
  const assignmentChanged =
    assigneeType !== previousAssigneeType ||
    String(nextTechId) !== String(previousTechId || "");
  // Gap 7: once an assignment decision is saved, changing it (Admin ->
  // Unassigned, technician swap, any assignee change) is a correction:
  // reason + confirmation required, recorded in history. The first
  // assignment needs neither. A declined job returns to Unassigned, so
  // assigning again after a decline is a fresh first decision.
  const hasSavedDecision = Boolean(repair.assignment?.assignedAt)
    && repair.assignment?.responseStatus !== "declined";
  const changeReason = trim(req.body.reason || req.body.note);
  if (hasSavedDecision && assignmentChanged && !changeReason) {
    throw new ApiError(400, "Assignment is already saved. Add a reason before changing who handles this job.");
  }
  if (hasSavedDecision && assignmentChanged && req.body.confirmIrreversible !== true) {
    throw new ApiError(400, "Confirm the assignment change first. The change and its reason are recorded in history.");
  }
  let tech = null;
  if (assigneeType === "technician") {
    tech = await User.findOne({ _id: trim(req.body.technicianId), role: "technician" }).select("-password");
    if (!tech) throw new ApiError(404, "Technician not found.");
    const eligibility = assignmentEligibility(tech, await activeJobCount(tech._id, repair._id));
    if (!eligibility.ok) throw new ApiError(400, eligibility.reason);
  }
  const responseHours = Number(req.body.responseDeadlineHours);
  repair.assignment = {
    ...(repair.assignment || {}),
    assigneeType,
    technician: tech?._id || null,
    assignedBy: req.user._id,
    assignedAt: new Date(),
    responseStatus: assigneeType === "technician" ? "pending" : assigneeType === "admin" ? "not_required" : "none",
    respondedAt: null,
    declineReason: "",
    responseDeadlineAt:
      assigneeType === "technician"
        ? toDate(req.body.responseDeadlineAt) || (Number.isFinite(responseHours) && responseHours > 0 ? new Date(Date.now() + responseHours * 3600000) : null)
        : null,
    deadlineAt: toDate(req.body.deadlineAt) || repair.assignment?.deadlineAt || null,
    shareCustomerContact: req.body.shareCustomerContact === true
  };
  repair.assignedBy = req.user._id;
  const label = assigneeType === "technician" ? tech.name : assigneeType === "admin" ? "Me (Admin)" : "Unassigned";
  const isCorrection = hasSavedDecision && assignmentChanged;
  pushHistory(repair, req.user, isCorrection ? "reassigned" : "assigned", `Admin assigned this job to ${label}.${changeReason ? ` Reason: ${changeReason}` : ""}`);
  appendRepairProcessHistory(repair, req.user, {
    action: isCorrection ? "assignment_corrected" : "assignment_decided",
    fromStatus: repair.status,
    toStatus: repair.status,
    reason: changeReason,
    summary: isCorrection
      ? `Assignment changed from ${previousAssigneeType} to ${label}.`
      : `Assign step: ${label}.`,
    irreversible: isCorrection
  });
  repair.timeline = [...(repair.timeline || []), {
    status: repair.status, label: "Technician assignment updated",
    message: assigneeType === "technician" ? "A technician was assigned to your repair." : assigneeType === "admin" ? "FixHub Admin is handling your repair." : "Your repair is in the pending queue.",
    actorUser: req.user._id, actorName: req.user.name || "Admin", actorRole: "admin", createdAt: new Date()
  }];
  await repair.save();
  await syncConversationTechnician(repair);
  await repair.populate([{ path: "assignment.technician", select: "name email avatar phone role technicianProfile" }, { path: "customer", select: "name email avatar phone role" }]);
  if (tech) {
    await notify({ repair, actor: req.user, userId: tech._id, title: `New job assigned: ${repair.requestNumber}`, message: "Admin assigned you a repair job. Accept or decline it in My jobs.", link: "/technician" });
  }
  if (previousTechId && String(previousTechId) !== String(tech?._id || "")) {
    await notify({ repair, actor: req.user, userId: previousTechId, title: `Job reassigned: ${repair.requestNumber}`, message: "Admin moved this job to another assignee. It is no longer in your list.", link: "/technician" });
  }
  await recordActivity({
    actor: req.user, action: "technician_assigned", title: "Repair assigned",
    message: `${repair.requestNumber} assigned to ${label}.`, category: "repair",
    subjectType: "repair_request", subjectId: String(repair._id), severity: "info", link: `/admin/repairs/${repair._id}`
  }).catch(() => {});
  res.json({ message: `Assigned to ${label}.`, repairRequest: serializeRepairRequest(repair, req.user) });
});

// ---------- Technician: respond / dashboard / earnings ----------
export const respondAssignmentTechnician = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  // IDOR guard: only the current assignee may respond; others get 404.
  if (!repair || String(repair.assignment?.technician?._id || repair.assignment?.technician || "") !== String(req.user._id)) {
    throw new ApiError(404, "Assigned job not found.");
  }
  if (repair.assignment.responseStatus !== "pending") throw new ApiError(400, "This assignment was already answered.");
  const action = trim(req.body.action);
  if (!["accept", "decline"].includes(action)) throw new ApiError(400, "Choose Accept job or Decline.");
  if (action === "accept") {
    repair.assignment = { ...repair.assignment, responseStatus: "accepted", respondedAt: new Date(), declineReason: "" };
    // Locked process: accepting assignment never skips review, quote,
    // customer approval, or schedule. Repair starts only at its step.
    pushHistory(repair, req.user, "accepted", `${req.user.name} accepted the job. Booking step stays ${repair.status}.`);
  } else {
    const reason = trim(req.body.reason);
    if (!reason) throw new ApiError(400, "Add a decline reason so Admin can reassign with audit history.");
    repair.assignment = {
      ...repair.assignment, assigneeType: "unassigned", technician: null,
      responseStatus: "declined", respondedAt: new Date(), declineReason: reason, shareCustomerContact: false
    };
    pushHistory(repair, req.user, "declined", `${req.user.name} declined the job.${reason ? ` Reason: ${reason}` : ""} Booking returned to Unassigned.`);
    // Customer never sees the decline: no customer timeline entry.
  }
  appendRepairProcessHistory(repair, req.user, {
    action: action === "accept" ? "assignment_accepted" : "assignment_declined",
    fromStatus: repair.status,
    toStatus: repair.status,
    reason: action === "decline" ? trim(req.body.reason) : "",
    summary: action === "accept" ? "Technician accepted assignment. Diagnosis is next." : "Technician declined assignment. Admin must reassign.",
    irreversible: true
  });
  await repair.save();
  await syncConversationTechnician(repair);
  await repair.populate([{ path: "assignment.technician", select: "name email avatar phone role technicianProfile" }, { path: "customer", select: "name email avatar phone role" }]);
  await notify({
    repair, actor: req.user, role: "admin",
    title: action === "accept" ? `Technician accepted: ${repair.requestNumber}` : `Technician declined: ${repair.requestNumber}`,
    message: action === "accept" ? `${req.user.name} accepted the job.` : `${req.user.name} declined. Reassign it from Pending bookings.`,
    link: `/admin/repairs/${repair._id}`
  });
  res.json({ message: action === "accept" ? "Job accepted." : "Job declined. Admin was notified.", repairRequest: serializeRepairRequest(repair, req.user) });
});

async function earningsRows(technicianId) {
  const rows = await RepairRequest.find({
    "assignment.technician": technicianId,
    "finalApproval.status": "approved"
  }).select("requestNumber status completedAt finalApproval assignment device").sort({ completedAt: -1 });
  return rows.map((r) => ({
    _id: r._id,
    requestNumber: r.requestNumber,
    device: [r.device?.brand, r.device?.model].filter(Boolean).join(" ") || r.device?.type || "",
    completedAt: r.completedAt || r.finalApproval?.reviewedAt || null,
    amountCollected: r.finalApproval.amountCollected,
    partsCost: r.finalApproval.partsCost,
    netAmount: r.finalApproval.netAmount,
    technicianShare: r.finalApproval.technicianShare,
    fixhubShare: r.finalApproval.fixhubShare,
    commissionType: r.finalApproval.commissionType,
    commissionValue: r.finalApproval.commissionValue,
    payoutStatus: r.finalApproval.payoutStatus,
    payoutPaidAt: r.finalApproval.payoutPaidAt,
    payoutReference: r.finalApproval.payoutReference || ""
  }));
}

export const technicianDashboard = asyncHandler(async (req, res) => {
  const jobs = await RepairRequest.find({
    "assignment.technician": req.user._id,
    "assignment.responseStatus": { $in: ["pending", "accepted"] }
  }).sort({ updatedAt: -1 }).populate([
    { path: "customer", select: "name avatar role" },
    { path: "assignment.technician", select: "name avatar role technicianProfile" }
  ]);
  const earnings = await earningsRows(req.user._id);
  const sum = (key, filter = () => true) => Math.round(earnings.filter(filter).reduce((s, e) => s + Number(e[key] || 0), 0) * 100) / 100;
  res.json({
    technician: serializeTechnician(req.user, { activeJobs: jobs.filter((j) => ACTIVE_ASSIGNMENT_STATUSES.includes(j.status)).length }),
    newAssignments: jobs.filter((j) => j.assignment.responseStatus === "pending").map((j) => serializeRepairRequest(j, req.user)),
    activeJobs: jobs.filter((j) => j.assignment.responseStatus === "accepted" && ACTIVE_ASSIGNMENT_STATUSES.includes(j.status)).map((j) => serializeRepairRequest(j, req.user)),
    earnings: {
      rows: earnings,
      totalEarned: sum("technicianShare"),
      unpaid: sum("technicianShare", (e) => e.payoutStatus === "unpaid"),
      paid: sum("technicianShare", (e) => e.payoutStatus === "paid")
    }
  });
});

export const updateMyAvailability = asyncHandler(async (req, res) => {
  const availability = trim(req.body.availability);
  if (!["available", "busy", "off"].includes(availability)) throw new ApiError(400, "Availability must be available, busy, or off.");
  req.user.technicianProfile = { ...(req.user.technicianProfile || {}), availability };
  await req.user.save();
  res.json({ message: `Availability: ${availability}.`, technician: serializeTechnician(req.user, { activeJobs: await activeJobCount(req.user._id) }) });
});

export const adminEarnings = asyncHandler(async (req, res) => {
  const technicians = await User.find({ role: "technician" }).select("-password").sort({ name: 1 });
  const rows = [];
  for (const tech of technicians) {
    const earnings = await earningsRows(tech._id);
    rows.push({
      technician: serializeTechnician(tech, { activeJobs: await activeJobCount(tech._id), adminView: true }),
      totalEarned: earnings.reduce((s, e) => s + Number(e.technicianShare || 0), 0),
      unpaid: earnings.filter((e) => e.payoutStatus === "unpaid").reduce((s, e) => s + Number(e.technicianShare || 0), 0),
      jobs: earnings
    });
  }
  // Jobs waiting for admin final approval, newest first.
  const forApproval = await RepairRequest.find({ status: "for_approval" }).sort({ updatedAt: -1 }).populate([
    { path: "customer", select: "name email avatar phone role" },
    { path: "assignment.technician", select: "name email avatar phone role technicianProfile" }
  ]);
  res.json({ technicians: rows, forApproval: forApproval.map((j) => serializeRepairRequest(j, req.user)) });
});

// ---------- Technician submit + Admin final approval / payout ----------
export const submitForApprovalTechnician = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  if (!repair || String(repair.assignment?.technician?._id || repair.assignment?.technician || "") !== String(req.user._id) || repair.assignment.responseStatus !== "accepted") {
    throw new ApiError(404, "Assigned job not found.");
  }
  assertRepairProcessAction(repair, "technician_submit");
  if (req.body.confirmIrreversible !== true) {
    throw new ApiError(400, "Confirm the work summary first. Submitted work locks until Admin approves or sends it back with a note.");
  }
  const workNotes = trim(req.body.workNotes);
  if (!workNotes && !(repair.proofOfCompletionAttachments || []).length) {
    throw new ApiError(400, "Add work notes or upload proof of completion before submitting for approval.");
  }
  repair.technicianNotes = workNotes || repair.technicianNotes || "";
  const previousStatus = repair.status;
  repair.status = "for_approval";
  repair.finalApproval = {
    ...(repair.finalApproval || {}), status: "pending",
    submittedBy: req.user._id, submittedAt: new Date(), workNotes,
    reviewedBy: null, reviewedAt: null, reviewNote: ""
  };
  pushHistory(repair, req.user, "submitted_for_approval", `${req.user.name} marked the job done. Waiting for Admin final approval.`);
  appendRepairProcessHistory(repair, req.user, {
    action: "technician_submitted_for_approval",
    fromStatus: previousStatus,
    toStatus: "for_approval",
    summary: workNotes || "Proof of completion uploaded.",
    irreversible: true
  });
  await repair.save();
  await repair.populate([{ path: "assignment.technician", select: "name email avatar phone role technicianProfile" }, { path: "customer", select: "name email avatar phone role" }]);
  await notify({ repair, actor: req.user, role: "admin", title: `For approval: ${repair.requestNumber}`, message: `${req.user.name} submitted the job for final approval.`, link: `/admin/repairs/${repair._id}` });
  res.json({ message: "Submitted for Admin final approval. The job is not completed yet.", repairRequest: serializeRepairRequest(repair, req.user) });
});

export const finalApprovalAdmin = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  if (!repair) throw new ApiError(404, "Repair request not found.");
  const action = trim(req.body.action);
  if (!["approve", "send_back"].includes(action)) throw new ApiError(400, "Choose Approve for pickup or Send back.");
  if (repair.status !== "for_approval" && repair.finalApproval?.status !== "pending") {
    throw new ApiError(400, "This job is not waiting for final approval.");
  }
  const note = trim(req.body.note);
  if (action === "send_back") {
    if (!note) throw new ApiError(400, "Add a note so the technician knows what to fix.");
    repair.status = "in_progress";
    repair.finalApproval = { ...(repair.finalApproval || {}), status: "sent_back", reviewedBy: req.user._id, reviewedAt: new Date(), reviewNote: note };
    pushHistory(repair, req.user, "sent_back", `Admin sent the job back: ${note}`);
    appendRepairProcessHistory(repair, req.user, {
      action: "admin_sent_back", fromStatus: "for_approval", toStatus: "in_progress",
      reason: note, summary: "Admin reopened repair step for correction.", irreversible: true
    });
    await repair.save();
    const techId = repair.assignment?.technician?._id || repair.assignment?.technician;
    if (techId) await notify({ repair, actor: req.user, userId: techId, title: `Job sent back: ${repair.requestNumber}`, message: note, link: "/technician" });
    return res.json({ message: "Sent back to the technician.", repairRequest: serializeRepairRequest(repair, req.user) });
  }
  const amountCollected = Number(req.body.amountCollected);
  if (!Number.isFinite(amountCollected) || amountCollected < 0) throw new ApiError(400, "Enter the exact amount collected (0 if none).");
  const partsCost = Number(req.body.partsCost ?? (repair.partsUsed || []).reduce((s, p) => s + Number(p.quantity || 0) * Number(p.cost || 0), 0));
  if (!Number.isFinite(partsCost) || partsCost < 0) throw new ApiError(400, "Parts/direct cost cannot be negative.");
  if (req.body.confirmIrreversible !== true) {
    throw new ApiError(400, "Confirm the final approval summary first. Money split and earnings lock after approval.");
  }
  const paymentMethod = trim(req.body.paymentMethod).toLowerCase();
  const paymentReference = trim(req.body.paymentReference);
  if (amountCollected > 0 && !paymentMethod) {
    throw new ApiError(400, "Choose how the amount was collected, or enter 0 if payment will be settled at pickup.");
  }
  if (amountCollected > 0 && paymentMethod !== "cash" && !paymentReference) {
    throw new ApiError(400, "Add the payment reference for a non-cash collected amount.");
  }
  const tech = repair.assignment?.technician;
  const profile = tech?.technicianProfile || {};
  const money = tech
    ? computeCommission({ amountCollected, partsCost, commissionType: profile.commissionType, commissionValue: profile.commissionValue })
    : { ...computeCommission({ amountCollected, partsCost, commissionType: "percent", commissionValue: 0 }), technicianShare: 0 };
  money.fixhubShare = Math.round((money.netAmount - money.technicianShare) * 100) / 100;
  repair.finalApproval = {
    ...(repair.finalApproval || {}), status: "approved",
    reviewedBy: req.user._id, reviewedAt: new Date(), reviewNote: note,
    ...money,
    payoutStatus: tech && money.technicianShare > 0 ? "unpaid" : "not_applicable",
    payoutPaidAt: null, payoutReference: ""
  };
  // Locked process: Admin approval opens Payment / pickup. It does
  // not skip payment settlement or claim-code release to Completed.
  repair.status = "ready_for_pickup";
  repair.completedAt = null;
  if (!repair.claimOtp || (repair.claimOtpExpiresAt && new Date(repair.claimOtpExpiresAt).getTime() < Date.now())) {
    const crypto = await import("crypto");
    repair.claimOtp = crypto.randomInt(100000, 999999).toString();
    repair.claimOtpExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  }
  const approvedAmount = Number(repair.quote?.approvedAmount || 0);
  if (!isPaymentSettled(repair)) {
    repair.quote = {
      ...(repair.quote?.toObject?.() || repair.quote || {}),
      // Sequential flow: Approve records earnings/collected amount,
      // but Payment is its own next screen. Do not mark paid here;
      // Admin confirms paid/waived at Payment before Claim unlocks.
      paymentStatus: amountCollected > 0 ? "pending" : "unpaid",
      paymentMethod: amountCollected > 0 ? paymentMethod : repair.quote?.paymentMethod || "",
      paymentReference: amountCollected > 0 ? paymentReference : repair.quote?.paymentReference || "",
      paidAt: null
    };
  }
  repair.costing = {
    ...(repair.costing?.toObject?.() || repair.costing || {}),
    totalPaid: amountCollected,
    paidAt: amountCollected > 0 ? new Date() : repair.costing?.paidAt || null
  };
  pushHistory(repair, req.user, "approved_ready_for_pickup", `Admin approved finished work and opened payment/pickup. Collected ${money.amountCollected}, parts ${money.partsCost}, net ${money.netAmount}, technician share ${money.technicianShare}, FixHub share ${money.fixhubShare}.`);
  appendRepairProcessHistory(repair, req.user, {
    action: "admin_final_approval",
    fromStatus: "for_approval",
    toStatus: "ready_for_pickup",
    reason: note,
    summary: `Admin approved work. Collected ${money.amountCollected}; parts ${money.partsCost}; net ${money.netAmount}; technician ${money.technicianShare}; FixHub ${money.fixhubShare}. Payment/pickup is next.`,
    irreversible: true
  });
  repair.timeline = [...(repair.timeline || []), {
    status: "ready_for_pickup", label: "Ready for pickup", message: "Admin approved the finished repair. Payment and claim-code release are next.",
    actorUser: req.user._id, actorName: req.user.name || "Admin", actorRole: "admin", createdAt: new Date()
  }];
  await repair.save();
  await repair.populate([{ path: "assignment.technician", select: "name email avatar phone role technicianProfile" }, { path: "customer", select: "name email avatar phone role" }]);
  if (tech?._id) await notify({ repair, actor: req.user, userId: tech._id, title: `Approved: ${repair.requestNumber}`, message: `Admin approved the job. Your earnings for this job: ${money.technicianShare}.`, link: "/technician/earnings" });
  if (repair.customer) await notify({ repair, actor: req.user, userId: repair.customer._id || repair.customer, title: `Ready for pickup: ${repair.requestNumber}`, message: "Admin approved the finished repair. Payment and claim-code release are next.", link: "/repairs" });
  await recordActivity({
    actor: req.user, action: "technician_job_approved", title: "Job approved; ready for pickup",
    message: `${repair.requestNumber}: net ${money.netAmount}, technician ${money.technicianShare}, FixHub ${money.fixhubShare}. Only the FixHub share is MJ net profit.`,
    category: "repair", subjectType: "repair_request", subjectId: String(repair._id), severity: "success", link: `/admin/repairs/${repair._id}`
  }).catch(() => {});
  return res.json({ message: "Approved. Earnings recorded; Payment is the next step, then Claim.", repairRequest: serializeRepairRequest(repair, req.user) });
});

export const markPayoutPaidAdmin = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  if (!repair) throw new ApiError(404, "Repair request not found.");
  if (repair.finalApproval?.payoutStatus !== "unpaid") throw new ApiError(400, "No unpaid technician payout on this job.");
  if (req.body.confirmIrreversible !== true) throw new ApiError(400, "Confirm the payout summary first. Paid payout is locked.");
  repair.finalApproval = {
    ...(repair.finalApproval || {}), payoutStatus: "paid",
    payoutPaidAt: new Date(), payoutReference: trim(req.body.reference)
  };
  pushHistory(repair, req.user, "payout_paid", `Admin marked technician payout paid (${repair.finalApproval.technicianShare}).${trim(req.body.reference) ? ` Reference: ${trim(req.body.reference)}` : ""}`);
  appendRepairProcessHistory(repair, req.user, {
    action: "technician_payout_paid", fromStatus: repair.status, toStatus: repair.status,
    summary: `Technician payout ${repair.finalApproval.technicianShare} paid${trim(req.body.reference) ? `, reference ${trim(req.body.reference)}` : ""}.`,
    irreversible: true
  });
  await repair.save();
  const techId = repair.assignment?.technician?._id || repair.assignment?.technician;
  if (techId) await notify({ repair, actor: req.user, userId: techId, title: `Payout paid: ${repair.requestNumber}`, message: "Admin marked your payout for this job as paid.", link: "/technician/earnings" });
  res.json({ message: "Payout marked paid.", repairRequest: serializeRepairRequest(repair, req.user) });
});
