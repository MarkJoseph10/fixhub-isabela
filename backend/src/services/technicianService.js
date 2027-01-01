// Technician assignment Phase 1 (Jan 1, 2027). Pure helpers so the
// rules (skills, workload cap, commission math, privacy) are testable
// without a database. Admin sets every value; nothing is invented.
import crypto from "crypto";

export const TECHNICIAN_SKILLS = [
  "Phone screen / LCD",
  "Phone battery",
  "Charging port / board",
  "Phone buttons / camera / speaker",
  "Laptop screen / keyboard",
  "Laptop battery / charger",
  "SSD / RAM upgrade",
  "Desktop PC parts",
  "Custom PC build",
  "Windows / OS install",
  "Software / drivers",
  "Troubleshooting / check-up"
];

export const ACTIVE_ASSIGNMENT_STATUSES = ["pending", "reviewing", "quoted", "approved", "scheduled", "in_progress", "waiting_parts", "ready_for_pickup", "for_approval"];

export function normalizeSkills(value) {
  const list = Array.isArray(value) ? value : String(value || "").split(",");
  return [...new Set(list.map((s) => String(s || "").trim()).filter(Boolean))].slice(0, 30);
}

export function roundMoney(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

// net = collected - parts/direct costs. Technician share comes from
// the admin-set rule only (percent of net, or fixed per job), never
// more than the net. FixHub share is the remainder (MJ net profit).
export function computeCommission({ amountCollected, partsCost = 0, commissionType = "percent", commissionValue = 0 }) {
  const collected = roundMoney(Math.max(0, Number(amountCollected || 0)));
  const parts = roundMoney(Math.max(0, Number(partsCost || 0)));
  const net = roundMoney(Math.max(0, collected - parts));
  const value = Math.max(0, Number(commissionValue || 0));
  let technicianShare = commissionType === "fixed" ? value : (net * Math.min(value, 100)) / 100;
  technicianShare = roundMoney(Math.min(net, technicianShare));
  return {
    amountCollected: collected,
    partsCost: parts,
    netAmount: net,
    technicianShare,
    fixhubShare: roundMoney(net - technicianShare),
    commissionType: commissionType === "fixed" ? "fixed" : "percent",
    commissionValue: value
  };
}

export function skillMatchScore(skills = [], repair = {}) {
  const text = `${repair.device?.type || ""} ${repair.issueDescription || ""} ${repair.serviceKey || ""}`.toLowerCase();
  const hints = [
    [/lcd|screen|display/, "Phone screen / LCD"],
    [/battery/, "Phone battery"],
    [/charg/, "Charging port / board"],
    [/button|camera|speaker|earpiece/, "Phone buttons / camera / speaker"],
    [/laptop.*(lcd|screen|keyboard)|keyboard/, "Laptop screen / keyboard"],
    [/ssd|hdd|ram|storage|memory/, "SSD / RAM upgrade"],
    [/desktop|pc build|custom pc/, "Custom PC build"],
    [/windows|os install|reformat/, "Windows / OS install"],
    [/driver|software|virus/, "Software / drivers"]
  ];
  let score = 0;
  for (const [pattern, skill] of hints) {
    if (pattern.test(text) && skills.includes(skill)) score += 1;
  }
  if (/laptop/.test(text) && skills.some((s) => s.startsWith("Laptop"))) score += 1;
  if (/phone|iphone|android/.test(text) && skills.some((s) => s.startsWith("Phone"))) score += 1;
  return score;
}

// Returns { ok, reason } for assigning this technician right now.
export function assignmentEligibility(technician, activeJobs = 0) {
  const profile = technician?.technicianProfile || {};
  if (!technician || technician.role !== "technician") return { ok: false, reason: "Technician account not found." };
  if (profile.isActive === false) return { ok: false, reason: "This technician is deactivated." };
  if (profile.availability === "off") return { ok: false, reason: "Technician is Off and cannot be assigned." };
  const cap = profile.maxActiveJobs;
  if (cap !== null && cap !== undefined && Number(cap) >= 0 && activeJobs >= Number(cap)) {
    return { ok: false, reason: `Full: ${activeJobs}/${cap} active jobs (admin cap).` };
  }
  return { ok: true, reason: "" };
}

export function serializeTechnician(user, { activeJobs = 0, repair = null, adminView = false } = {}) {
  if (!user) return null;
  const profile = user.technicianProfile || {};
  const eligibility = assignmentEligibility(user, activeJobs);
  return {
    _id: user._id,
    name: user.name || "",
    // Email/phone are admin-only; customers see the name only.
    email: adminView ? user.email || "" : "",
    phone: adminView ? user.phone || "" : "",
    role: "technician",
    avatar: user.avatar || "",
    skills: normalizeSkills(profile.skills),
    availability: profile.availability || "off",
    maxActiveJobs: profile.maxActiveJobs ?? null,
    activeJobs,
    workloadLabel: profile.maxActiveJobs == null ? `${activeJobs} active` : `${activeJobs}/${profile.maxActiveJobs} active`,
    commissionType: profile.commissionType || "percent",
    commissionValue: Number(profile.commissionValue || 0),
    isActive: profile.isActive !== false,
    invitePending: Boolean(profile.inviteTokenHash),
    deactivatedAt: profile.deactivatedAt || null,
    skillMatch: repair ? skillMatchScore(normalizeSkills(profile.skills), repair) : 0,
    canAssign: eligibility.ok,
    cannotAssignReason: eligibility.ok ? "" : eligibility.reason
  };
}

export function hashInviteToken(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

export function createInviteToken() {
  return crypto.randomBytes(32).toString("hex");
}
