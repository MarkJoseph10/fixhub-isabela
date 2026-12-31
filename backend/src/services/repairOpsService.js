// Phase 3 repair operations: pure helpers (no DB, no secrets) so every
// feature is unit-testable. Prices/warranty only ever come from admin
// input; nothing here invents a price or a warranty period.
import { issueChoiceText } from "./estimateChoices.js";

export const ESTIMATE_DISCLAIMER =
  "This is only an estimate based on the service and device you picked. The final price is confirmed after the unit is checked, before any repair starts.";

export const REPAIR_STATUS_STEPS = [
  { key: "received", label: "Received", statuses: ["pending"] },
  { key: "checking", label: "Checking", statuses: ["reviewing"] },
  { key: "quote", label: "Quote", statuses: ["quoted", "approved", "rejected"] },
  { key: "scheduled", label: "Scheduled", statuses: ["scheduled"] },
  { key: "repairing", label: "Repairing", statuses: ["in_progress", "waiting_parts"] },
  { key: "ready", label: "Ready for pickup", statuses: ["ready_for_pickup"] },
  { key: "done", label: "Done", statuses: ["completed"] }
];

export function buildStatusTimeline(status = "") {
  const current = String(status || "").toLowerCase();
  if (current === "cancelled") {
    return REPAIR_STATUS_STEPS.map((step) => ({ ...step, state: "cancelled" }));
  }
  const currentIndex = REPAIR_STATUS_STEPS.findIndex((step) => step.statuses.includes(current));
  return REPAIR_STATUS_STEPS.map((step, index) => ({
    key: step.key,
    label: step.label,
    state:
      current === "completed"
        ? "done"
        : currentIndex === -1
          ? index === 0
            ? "current"
            : "upcoming"
          : index < currentIndex
            ? "done"
            : index === currentIndex
              ? "current"
              : "upcoming"
  }));
}

export function normalizePhone(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("0063")) digits = digits.slice(2);
  if (/^63\d{10}$/.test(digits)) digits = `0${digits.slice(2)}`;
  // Customers often type 917xxxxxxx without the leading 0.
  if (/^9\d{9}$/.test(digits)) digits = `0${digits}`;
  return digits;
}

// Repeat-customer lookup: a full number must match exactly (a substring
// match would return a different customer); a partial query (>=7 digits)
// matches only as a suffix, never a middle substring.
export function phoneMatches(candidateValue, queryValue) {
  const candidate = normalizePhone(candidateValue);
  const query = normalizePhone(queryValue);
  if (!candidate || query.length < 7) return false;
  if (query.length >= 11) return candidate === query;
  return candidate.endsWith(query);
}

export function roundMoney(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return 0;
  const rounded = Math.round((Math.abs(number) + Number.EPSILON) * 100) / 100;
  return number < 0 ? -rounded : rounded;
}

function nonNegativeMoney(value) {
  return roundMoney(Math.max(0, Number(value || 0) || 0));
}

function trimText(value = "") {
  return String(value || "").trim();
}

function deviceLabel(repair) {
  return [repair?.device?.brand, repair?.device?.model || repair?.device?.type]
    .filter(Boolean)
    .join(" ")
    .trim();
}

function pesoText(amount) {
  return `₱${Number(amount).toLocaleString("en-PH")}`;
}

function dateText(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
}

// Only a plain Messenger username or an m.me / facebook.com URL the admin
// typed becomes a link. Phone numbers never become Messenger links, and
// nothing is auto-sent: the admin taps copy or opens the link manually.
export function messengerUrlFromContact(contact = "") {
  const value = trimText(contact);
  if (!value) return "";
  const urlMatch = value.match(/^(?:https?:\/\/)?(?:www\.)?(?:m\.me|facebook\.com)\/([A-Za-z0-9._-]+)\/?$/i);
  if (urlMatch) return `https://m.me/${urlMatch[1]}`;
  if (/^[A-Za-z0-9._-]{3,}$/.test(value) && !/^\d+$/.test(value)) {
    return `https://m.me/${value}`;
  }
  return "";
}

export const MESSAGE_TEMPLATE_KEYS = [
  "received",
  "checking",
  "quote_ready",
  "waiting_parts",
  "ready_for_pickup",
  "warranty_reminder"
];

export function buildMessengerTemplates(repair) {
  const name = trimText(repair?.customerName || repair?.customer?.name) || "there";
  const device = deviceLabel(repair) || "your unit";
  const requestNumber = trimText(repair?.requestNumber);
  const quoteTotal = roundMoney(
    Number(repair?.quote?.approvedAmount || 0) ||
      Number(repair?.quote?.laborFee || 0) +
        Number(repair?.quote?.partsFee || 0) +
        Number(repair?.quote?.otherFee || 0)
  );
  const eta = dateText(repair?.etaAt || repair?.quote?.estimatedCompletionAt || repair?.dueAt);
  const warrantyEnd = dateText(repair?.warranty?.expiresAt);
  const ref = requestNumber ? ` (Request ${requestNumber})` : "";

  const templates = {
    received: `Hi ${name}! We received your ${device} here at FixHub Isabela, Aurora${ref}. We will check the unit first, then message you the quote before any repair starts. Thank you!`,
    checking: `Hi ${name}! We are now checking your ${device}${ref}. We will message you as soon as the quote is ready, and we will not start the repair until you approve the final price.`,
    quote_ready:
      quoteTotal > 0
        ? `Hi ${name}! The quote for your ${device}${ref} is ready: ${pesoText(quoteTotal)}. Please confirm if you approve so we can start. If you have questions, just reply here.`
        : `Hi ${name}! We finished checking your ${device}${ref}. We will message the final quote here, and we will not start until you approve it.`,
    waiting_parts: `Hi ${name}! Update on your ${device}${ref}: we are still waiting for parts. ${eta ? `Our target completion is around ${eta}. ` : ""}We will message you as soon as the part arrives and repair resumes. Sorry for the wait.`,
    ready_for_pickup: `Hi ${name}! Your ${device} is ready for pickup here at FixHub Isabela, Aurora${ref}. Please bring your request number when you claim it. Thank you!`,
    warranty_reminder: warrantyEnd
      ? `Hi ${name}! Friendly reminder: the warranty for your ${device}${ref} runs until ${warrantyEnd}. If you notice an issue covered by warranty, just message us here. Thank you!`
      : `Hi ${name}! About the warranty for your ${device}${ref}: we will confirm your warranty details here. Just message us if you notice any issue. Thank you!`
  };

  return MESSAGE_TEMPLATE_KEYS.map((key) => ({ key, text: templates[key] }));
}

// Most specific admin rate wins: exact issue-choice key beats legacy
// issue keyword, which beats device-only, which beats service-only.
// Inactive rates never match. A customer pick (issueKey) also expands to
// its label/keywords text so a legacy keyword rate (e.g. "cracked") still
// matches the Cracked screen choice; a legacy free-text request (no
// issueKey) can still match a choice rate through its saved keyword.
export function matchEstimateRate(
  rates = [],
  { serviceKey = "", deviceType = "", issue = "", issueKey = "" } = {}
) {
  const service = trimText(serviceKey).toLowerCase();
  const device = trimText(deviceType).toLowerCase();
  const pickedKey = trimText(issueKey).toLowerCase();
  const issueText = `${trimText(issue).toLowerCase()} ${issueChoiceText(service, pickedKey)}`.trim();
  let best = null;
  let bestScore = -1;
  for (const rate of rates || []) {
    if (!rate || rate.active === false) continue;
    if (trimText(rate.serviceKey).toLowerCase() !== service) continue;
    const rateDevice = trimText(rate.deviceType).toLowerCase();
    if (rateDevice && device && rateDevice !== device) continue;
    if (rateDevice && !device) continue;
    const rateKey = trimText(rate.issueKey).toLowerCase();
    const keyword = trimText(rate.issueKeyword).toLowerCase();
    let issueScore = 0;
    if (rateKey && pickedKey) {
      if (rateKey !== pickedKey) continue;
      issueScore = 4;
    } else if (keyword) {
      if (!issueText.includes(keyword)) continue;
      issueScore = 2;
    } else if (rateKey && !pickedKey) {
      // Choice-specific rate with no keyword: a typed issue cannot prove
      // it is that choice, so it does not match free text.
      continue;
    }
    const score = issueScore + (rateDevice ? 1 : 0);
    if (score > bestScore) {
      best = rate;
      bestScore = score;
    }
  }
  return best;
}

export function buildEstimate(rates, input) {
  const rate = matchEstimateRate(rates, input);
  if (!rate) {
    return {
      hasEstimate: false,
      minPrice: null,
      maxPrice: null,
      note: "",
      disclaimer: ESTIMATE_DISCLAIMER,
      message:
        "No price range is set for this yet. Message us the device model and issue, or bring the unit in for check-up; the final price is confirmed after check-up, before any repair starts."
    };
  }
  return {
    hasEstimate: true,
    minPrice: roundMoney(rate.minPrice),
    maxPrice: roundMoney(rate.maxPrice),
    note: trimText(rate.note),
    disclaimer: ESTIMATE_DISCLAIMER,
    message: ""
  };
}

export function computeRepairCosting(repair) {
  const partsCost = roundMoney(
    (repair?.partsUsed || []).reduce(
      (sum, part) =>
        sum + Math.max(0, Number(part.quantity || 0) || 0) * Math.max(0, Number(part.cost || 0) || 0),
      0
    )
  );
  const laborCharge = nonNegativeMoney(repair?.costing?.laborCharge ?? repair?.quote?.laborFee ?? 0);
  const otherCost = nonNegativeMoney(repair?.costing?.otherCost ?? 0);
  const quoteTotal = roundMoney(
    Number(repair?.quote?.approvedAmount || 0) ||
      Number(repair?.quote?.laborFee || 0) +
        Number(repair?.quote?.partsFee || 0) +
        Number(repair?.quote?.otherFee || 0)
  );
  const explicitPaid = repair?.costing?.totalPaid;
  // Admin-entered totalPaid wins even when it is 0 (free/warranty job);
  // only a missing value falls back to the paid-quote total.
  const totalPaid = nonNegativeMoney(
    explicitPaid !== undefined && explicitPaid !== null && explicitPaid !== ""
      ? explicitPaid
      : repair?.quote?.paymentStatus === "paid"
        ? quoteTotal
        : 0
  );
  return {
    partsCost,
    laborCharge,
    otherCost,
    totalCost: roundMoney(partsCost + otherCost),
    quoteTotal,
    totalPaid,
    profit: roundMoney(totalPaid - partsCost - otherCost),
    paidAt: repair?.costing?.paidAt || repair?.quote?.paidAt || null
  };
}

// Asia/Manila calendar boundaries without depending on server timezone.
export function manilaDateKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

export function summarizeCosting(repairs = [], now = new Date()) {
  const todayKey = manilaDateKey(now);
  const monthKey = todayKey.slice(0, 7);
  const blank = () => ({ count: 0, totalPaid: 0, partsCost: 0, otherCost: 0, profit: 0 });
  const today = blank();
  const month = blank();
  const all = blank();
  for (const repair of repairs || []) {
    const costing = computeRepairCosting(repair);
    if (costing.totalPaid <= 0) continue;
    const paidDate = costing.paidAt ? new Date(costing.paidAt) : null;
    const paidKey = paidDate && !Number.isNaN(paidDate.getTime()) ? manilaDateKey(paidDate) : "";
    for (const bucket of [all]) {
      bucket.count += 1;
      bucket.totalPaid = roundMoney(bucket.totalPaid + costing.totalPaid);
      bucket.partsCost = roundMoney(bucket.partsCost + costing.partsCost);
      bucket.otherCost = roundMoney(bucket.otherCost + costing.otherCost);
      bucket.profit = roundMoney(bucket.profit + costing.profit);
    }
    if (paidKey === todayKey) {
      today.count += 1;
      today.totalPaid = roundMoney(today.totalPaid + costing.totalPaid);
      today.partsCost = roundMoney(today.partsCost + costing.partsCost);
      today.otherCost = roundMoney(today.otherCost + costing.otherCost);
      today.profit = roundMoney(today.profit + costing.profit);
    }
    if (paidKey.startsWith(monthKey)) {
      month.count += 1;
      month.totalPaid = roundMoney(month.totalPaid + costing.totalPaid);
      month.partsCost = roundMoney(month.partsCost + costing.partsCost);
      month.otherCost = roundMoney(month.otherCost + costing.otherCost);
      month.profit = roundMoney(month.profit + costing.profit);
    }
  }
  return { today, month, all, dateKey: todayKey, monthKey };
}

export function warrantyStatus(repair, now = new Date()) {
  const startsAt = repair?.warranty?.startsAt || null;
  const expiresAt = repair?.warranty?.expiresAt || null;
  const claimStatus = repair?.warranty?.claimStatus || "none";
  if (!expiresAt) {
    return { hasWarranty: false, underWarranty: null, startsAt, expiresAt: null, claimStatus };
  }
  const end = new Date(expiresAt);
  const start = startsAt ? new Date(startsAt) : null;
  const underWarranty =
    !Number.isNaN(end.getTime()) &&
    now.getTime() <= end.getTime() &&
    (!start || Number.isNaN(start.getTime()) || now.getTime() >= start.getTime());
  return { hasWarranty: true, underWarranty, startsAt, expiresAt, claimStatus };
}

// Warranty end is computed only from admin-entered start + days.
// No default period is ever invented here.
export function computeWarrantyEnd(startsAt, durationDays) {
  const days = Math.floor(Number(durationDays || 0));
  if (!startsAt || !Number.isFinite(days) || days <= 0) return null;
  const start = new Date(startsAt);
  if (Number.isNaN(start.getTime())) return null;
  return new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
}

export function serializeInventoryPart(part) {
  const stock = Number(part?.stock || 0);
  const threshold = Number(part?.lowStockThreshold ?? 1);
  return {
    _id: part?._id,
    name: part?.name || "",
    variant: part?.variant || "",
    compatibleModels: part?.compatibleModels || [],
    stock,
    cost: roundMoney(part?.cost),
    supplierNote: part?.supplierNote || "",
    lowStockThreshold: threshold,
    lowStock: stock <= threshold,
    active: part?.active !== false,
    createdAt: part?.createdAt || null,
    updatedAt: part?.updatedAt || null
  };
}

export function serializeQueueEntryAdmin(entry) {
  return {
    _id: entry?._id,
    queueNumber: Number(entry?.queueNumber || 0),
    dateKey: entry?.dateKey || "",
    status: entry?.status || "waiting",
    serviceLabel: entry?.serviceLabel || "",
    deviceType: entry?.deviceType || "",
    customerName: entry?.customerName || "",
    contactNumber: entry?.contactNumber || "",
    note: entry?.note || "",
    repairRequest: entry?.repairRequest?._id || entry?.repairRequest || null,
    servedAt: entry?.servedAt || null,
    doneAt: entry?.doneAt || null,
    createdAt: entry?.createdAt || null,
    updatedAt: entry?.updatedAt || null
  };
}

// Public queue display: numbers and status only, never personal data.
export function serializeQueueEntryPublic(entry) {
  return {
    queueNumber: Number(entry?.queueNumber || 0),
    status: entry?.status || "waiting",
    serviceLabel: entry?.serviceLabel || ""
  };
}

export function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formula injection from customer-typed fields,
  // including a leading space/tab before = + - @ (spreadsheets trim it).
  // A plain negative number stays numeric so profit/loss still computes.
  const stripped = text.replace(/^[ \t]+/, "");
  const plainNumber = /^-?\d+(\.\d+)?$/.test(stripped);
  if (!plainNumber && (/^[=+\-@|%]/.test(stripped) || /^[\t\r]/.test(text))) {
    text = `'${text}`;
  }
  return `"${text.replaceAll('"', '""')}"`;
}

export function toCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(",")];
  for (const row of rows || []) {
    lines.push(headers.map((header) => csvCell(row[header])).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

export function repairsToCsvRows(repairs = []) {
  return (repairs || []).map((repair) => {
    const costing = computeRepairCosting(repair);
    const warranty = warrantyStatus(repair);
    return {
      requestNumber: repair.requestNumber || "",
      status: repair.status || "",
      customerName: repair.customerName || repair.customer?.name || "",
      contactNumber: repair.contactNumber || "",
      deviceType: repair.device?.type || "",
      brand: repair.device?.brand || "",
      model: repair.device?.model || "",
      issueDescription: repair.issueDescription || "",
      quoteTotal: costing.quoteTotal,
      partsCost: costing.partsCost,
      laborCharge: costing.laborCharge,
      otherCost: costing.otherCost,
      totalPaid: costing.totalPaid,
      profit: costing.profit,
      paymentStatus: repair.quote?.paymentStatus || "",
      warrantyStartsAt: warranty.startsAt || "",
      warrantyExpiresAt: warranty.expiresAt || "",
      warrantyClaimStatus: warranty.claimStatus,
      createdAt: repair.createdAt || "",
      completedAt: repair.completedAt || ""
    };
  });
}

export const REPAIR_CSV_HEADERS = [
  "requestNumber", "status", "customerName", "contactNumber", "deviceType",
  "brand", "model", "issueDescription", "quoteTotal", "partsCost",
  "laborCharge", "otherCost", "totalPaid", "profit", "paymentStatus",
  "warrantyStartsAt", "warrantyExpiresAt", "warrantyClaimStatus",
  "createdAt", "completedAt"
];

export function customersFromRepairs(repairs = []) {
  const byPhone = new Map();
  for (const repair of repairs || []) {
    const phone = normalizePhone(repair.contactNumber);
    if (!phone) continue;
    const existing = byPhone.get(phone) || {
      contactNumber: repair.contactNumber || phone,
      customerName: "",
      repairCount: 0,
      totalPaid: 0,
      lastRepairAt: null,
      requestNumbers: []
    };
    existing.repairCount += 1;
    existing.totalPaid = roundMoney(existing.totalPaid + computeRepairCosting(repair).totalPaid);
    if (!existing.customerName) {
      existing.customerName = repair.customerName || repair.customer?.name || "";
    }
    const created = repair.createdAt ? new Date(repair.createdAt) : null;
    if (created && (!existing.lastRepairAt || created > new Date(existing.lastRepairAt))) {
      existing.lastRepairAt = repair.createdAt;
    }
    if (repair.requestNumber) existing.requestNumbers.push(repair.requestNumber);
    byPhone.set(phone, existing);
  }
  return [...byPhone.values()].sort((a, b) => b.repairCount - a.repairCount);
}

export const CUSTOMER_CSV_HEADERS = [
  "customerName", "contactNumber", "repairCount", "totalPaid", "lastRepairAt", "requestNumbers"
];

export const INVENTORY_CSV_HEADERS = [
  "name", "variant", "compatibleModels", "stock", "cost", "supplierNote", "lowStockThreshold", "lowStock", "active"
];

export function inventoryToCsvRows(parts = []) {
  return (parts || []).map((part) => {
    const serialized = serializeInventoryPart(part);
    return {
      ...serialized,
      compatibleModels: (serialized.compatibleModels || []).join("; ")
    };
  });
}

// --- Phase 3+6 hardening: stock plan, backup, testimonials, growth ---

// Pure stock decisions so deduct/restore is unit-testable without a DB.
// Link deducts exactly once per entry; unlink restores only when the
// entry was actually deducted, and stock never goes negative.
export function planStockLink(part, quantity) {
  const qty = Math.floor(Number(quantity || 0));
  if (!part) return { ok: false, error: "Inventory part not found", newStock: null };
  if (part.active === false) return { ok: false, error: `${part.name || "Part"} is inactive and cannot be linked`, newStock: null };
  if (!Number.isFinite(qty) || qty < 1) return { ok: false, error: "Quantity must be at least 1", newStock: null };
  const stock = Math.max(0, Math.floor(Number(part.stock || 0) || 0));
  if (stock < qty) return { ok: false, error: `Not enough stock: ${part.name} has ${stock} left`, newStock: null };
  return { ok: true, error: "", quantity: qty, newStock: stock - qty };
}

export function planStockRestore(part, entry) {
  if (!part || !entry?.stockDeducted || !entry?.inventoryPartId) {
    return { ok: true, restored: 0, newStock: part ? Math.max(0, Number(part.stock || 0) || 0) : null };
  }
  const qty = Math.max(0, Math.floor(Number(entry.quantity || 0) || 0));
  return { ok: true, restored: qty, newStock: Math.max(0, Number(part.stock || 0) || 0) + qty };
}

// Compatibility is a warning, not a hard block: model naming varies
// ("Smart 8" vs "Infinix Smart 8"), so the admin decides.
export function partCompatibilityWarning(part, device) {
  const models = (part?.compatibleModels || []).map((m) => trimText(m).toLowerCase()).filter(Boolean);
  if (!models.length) return "";
  const deviceText = [device?.brand, device?.model, device?.type].filter(Boolean).join(" ").toLowerCase();
  if (!deviceText) return "";
  const fits = models.some((model) => deviceText.includes(model) || model.includes(deviceText));
  return fits ? "" : `${part.name} lists compatible models (${(part.compatibleModels || []).join(", ")}) that do not match this device (${deviceText}). Linked anyway - please double-check the exact model/variant.`;
}

// Backup export must never carry pickup codes or secrets, even though
// the repair record stores a claim OTP.
const BACKUP_DENY_KEYS = new Set([
  "claimOtp", "claimOtpExpiresAt", "password", "passwordHash", "token",
  "accessToken", "refreshToken", "secret", "otp", "pin"
]);

export function sanitizeForBackup(value) {
  if (Array.isArray(value)) return value.map(sanitizeForBackup);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      if (BACKUP_DENY_KEYS.has(key)) continue;
      out[key] = sanitizeForBackup(entry);
    }
    return out;
  }
  return value;
}

function plainRecord(record) {
  if (!record) return record;
  const raw = typeof record.toObject === "function" ? record.toObject() : record;
  return sanitizeForBackup(JSON.parse(JSON.stringify(raw)));
}

export const BACKUP_FORMAT = "fixhub-backup";
export const BACKUP_VERSION = 1;

export function buildJsonBackup({ repairs = [], inventory = [], estimateRates = [] } = {}, now = new Date()) {
  const cleanRepairs = (repairs || []).map(plainRecord);
  const cleanInventory = (inventory || []).map(plainRecord);
  const cleanRates = (estimateRates || []).map(plainRecord);
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    counts: {
      repairs: cleanRepairs.length,
      customers: customersFromRepairs(cleanRepairs).length,
      inventory: cleanInventory.length,
      estimateRates: cleanRates.length
    },
    repairs: cleanRepairs,
    customers: customersFromRepairs(cleanRepairs),
    inventory: cleanInventory,
    estimateRates: cleanRates
  };
}

// Dry-run validation only: reports what an import WOULD create/skip.
// It never writes, overwrites, or deletes. Existing records (matched by
// requestNumber / part name+variant) would be skipped, not replaced.
export function validateBackupPayload(payload, existing = {}) {
  const errors = [];
  const warnings = [];
  const result = {
    valid: false, dryRun: true, errors, warnings,
    wouldCreate: { repairs: 0, inventory: 0, estimateRates: 0 },
    wouldSkipExisting: { repairs: 0, inventory: 0 },
    counts: { repairs: 0, inventory: 0, estimateRates: 0 }
  };
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    errors.push("Backup file must be a JSON object exported from FixHub.");
    return result;
  }
  if (payload.format !== BACKUP_FORMAT) errors.push(`Backup format must be "${BACKUP_FORMAT}".`);
  if (Number(payload.version) !== BACKUP_VERSION) errors.push(`Unsupported backup version: ${payload.version ?? "missing"}.`);
  for (const key of ["repairs", "inventory", "estimateRates"]) {
    if (payload[key] !== undefined && !Array.isArray(payload[key])) errors.push(`"${key}" must be a list.`);
  }
  if (errors.length) return result;

  const existingRequests = new Set(existing.requestNumbers || []);
  const existingParts = new Set((existing.partKeys || []).map((k) => String(k).toLowerCase()));
  const seenRequests = new Set();
  const repairs = payload.repairs || [];
  result.counts.repairs = repairs.length;
  repairs.forEach((repair, index) => {
    const label = `repairs[${index}]`;
    if (!repair || typeof repair !== "object") { errors.push(`${label} is not a record.`); return; }
    const requestNumber = trimText(repair.requestNumber);
    if (!requestNumber) { errors.push(`${label} has no requestNumber.`); return; }
    if (seenRequests.has(requestNumber)) { errors.push(`${label} duplicates requestNumber ${requestNumber} in the file.`); return; }
    seenRequests.add(requestNumber);
    if (repair.claimOtp || repair.claimOtpExpiresAt) warnings.push(`${label} contains a pickup code; it would be ignored on import.`);
    if (existingRequests.has(requestNumber)) result.wouldSkipExisting.repairs += 1;
    else result.wouldCreate.repairs += 1;
  });

  const inventory = payload.inventory || [];
  result.counts.inventory = inventory.length;
  inventory.forEach((part, index) => {
    const label = `inventory[${index}]`;
    if (!part || typeof part !== "object" || !trimText(part.name)) { errors.push(`${label} has no part name.`); return; }
    if (Number(part.stock || 0) < 0 || Number(part.cost || 0) < 0) { errors.push(`${label} has negative stock or cost.`); return; }
    const key = `${trimText(part.name)}|${trimText(part.variant)}`.toLowerCase();
    if (existingParts.has(key)) result.wouldSkipExisting.inventory += 1;
    else result.wouldCreate.inventory += 1;
  });

  const rates = payload.estimateRates || [];
  result.counts.estimateRates = rates.length;
  rates.forEach((rate, index) => {
    if (!rate || typeof rate !== "object" || !trimText(rate.serviceKey)) {
      errors.push(`estimateRates[${index}] has no serviceKey.`);
      return;
    }
    if (Number(rate.maxPrice || 0) < Number(rate.minPrice || 0)) {
      errors.push(`estimateRates[${index}] maxPrice is lower than minPrice.`);
      return;
    }
    result.wouldCreate.estimateRates += 1;
  });

  result.valid = errors.length === 0;
  return result;
}

// Create-missing-only import plan (Dec 31, 2026, MJ approved): records
// that already exist (repair requestNumber, part name+variant, estimate
// serviceKey+deviceType+issueKeyword) are skipped, never overwritten or
// deleted. Ids, account links, and secrets are stripped so a backup from
// another database cannot hijack local rows or resurrect pickup codes.
const IMPORT_STRIP_KEYS = new Set(["_id", "id", "__v", "customer", "user", "createdAt", "updatedAt"]);

export function estimateRateKey(rate = {}) {
  return [rate.serviceKey, rate.deviceType, rate.issueKey, rate.issueKeyword]
    .map((part) => trimText(part).toLowerCase())
    .join("|");
}

function importRecord(record) {
  const clean = sanitizeForBackup(JSON.parse(JSON.stringify(record || {})));
  for (const key of IMPORT_STRIP_KEYS) delete clean[key];
  return clean;
}

export function planBackupImport(payload, existing = {}) {
  const report = validateBackupPayload(payload, existing);
  const plan = { report, create: { repairs: [], inventory: [], estimateRates: [] } };
  if (!report.valid) return plan;

  const existingRequests = new Set(existing.requestNumbers || []);
  const existingParts = new Set((existing.partKeys || []).map((k) => String(k).toLowerCase()));
  const existingRates = new Set((existing.rateKeys || []).map((k) => String(k).toLowerCase()));
  let skippedRates = 0;

  for (const repair of payload.repairs || []) {
    if (!existingRequests.has(trimText(repair.requestNumber))) {
      plan.create.repairs.push(importRecord(repair));
    }
  }
  for (const part of payload.inventory || []) {
    const key = `${trimText(part.name)}|${trimText(part.variant)}`.toLowerCase();
    if (!existingParts.has(key)) plan.create.inventory.push(importRecord(part));
  }
  for (const rate of payload.estimateRates || []) {
    if (existingRates.has(estimateRateKey(rate))) skippedRates += 1;
    else plan.create.estimateRates.push(importRecord(rate));
  }
  report.wouldSkipExisting.estimateRates = skippedRates;
  report.wouldCreate.estimateRates = plan.create.estimateRates.length;
  return plan;
}

// Public testimonial: ONLY a completed repair the customer rated.
// No contact number, no request number, first name only.
export function serializeRepairTestimonial(repair) {
  const rating = Number(repair?.rating?.rating || 0);
  if (repair?.status !== "completed" || !repair?.rating?.createdAt) return null;
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) return null;
  const firstName = trimText(repair.customerName || repair.customer?.name).split(/\s+/)[0] || "";
  return {
    rating,
    comment: trimText(repair.rating.comment),
    customerFirstName: firstName || "Verified repair customer",
    device: [repair.device?.brand, repair.device?.model || repair.device?.type].filter(Boolean).join(" "),
    serviceType: repair.serviceType || "",
    completedAt: repair.completedAt || repair.rating.createdAt
  };
}

export function repairTestimonials(repairs = [], limit = 20) {
  return (repairs || [])
    .map(serializeRepairTestimonial)
    .filter(Boolean)
    .sort((a, b) => new Date(b.completedAt || 0) - new Date(a.completedAt || 0))
    .slice(0, Math.max(0, Math.min(50, Number(limit) || 20)));
}

// Copy-only Facebook captions in MJ's pattern. Nothing is auto-posted.
export function buildFbPostTemplates({ serviceLabel = "", deviceLabel: device = "" } = {}) {
  const service = trimText(serviceLabel) || "repair";
  const unit = trimText(device);
  const doneLine = unit ? `${service} done - ${unit}` : `${service} done`;
  return [
    { key: "repair_done", label: "Repair done", text: `${doneLine}\npm lang sa mga magpapagawa\nAurora, Isabela` },
    {
      key: "before_after",
      label: "Before / after (only with customer consent)",
      text: `${doneLine}\nbefore and after\npm lang sa mga magpapagawa\nAurora, Isabela`
    },
    {
      key: "booking_open",
      label: "Booking open",
      text: "open po tayo for repair booking\nphone / laptop / pc - parts replacement, os install, custom pc build\npm lang sa mga magpapagawa\nAurora, Isabela"
    },
    {
      key: "estimate",
      label: "Estimate / check-up",
      text: "may sira phone, laptop, o pc niyo?\npm niyo model at issue para ma-check\nfinal price confirmed after check-up, bago simulan\nAurora, Isabela"
    }
  ];
}

export const FIRST_LISTING_CHECKLIST = [
  "Exact model and variant confirmed from the actual unit (not a sample photo)",
  "Real photos of the actual unit, including any visible defect",
  "Defects and repair history written honestly in the listing",
  "Starting bid and end date/time set by admin (no buy-now)",
  "Contact and meetup/pickup area (Aurora, Isabela) stated",
  "Bogus-bid rule checked: winner contact verified before marking sold"
];

export function buildShareLinks(baseUrl = "") {
  const base = trimText(baseUrl).replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s/]+/.test(base)) return [];
  return [
    { key: "booking", label: "Repair booking", url: `${base}/?book=1` },
    { key: "track", label: "Track repair", url: `${base}/track-repair` },
    { key: "estimate", label: "Estimate calculator", url: `${base}/estimate` },
    { key: "queue", label: "Walk-in queue", url: `${base}/queue` },
    { key: "bidding", label: "Phone bidding", url: `${base}/bidding` }
  ];
}

// Basic real stats from repair records only - no invented numbers.
export function summarizeRepairStats(repairs = [], now = new Date()) {
  const byStatus = {};
  let completed = 0;
  let activeWarranty = 0;
  let warrantyClaims = 0;
  for (const repair of repairs || []) {
    const status = repair?.status || "unknown";
    byStatus[status] = (byStatus[status] || 0) + 1;
    if (status === "completed") completed += 1;
    const warranty = warrantyStatus(repair, now);
    if (warranty.underWarranty) activeWarranty += 1;
    if (warranty.claimStatus && warranty.claimStatus !== "none") warrantyClaims += 1;
  }
  const costing = summarizeCosting(repairs, now);
  return {
    totalRepairs: (repairs || []).length,
    byStatus,
    completed,
    activeWarranty,
    warrantyClaims,
    testimonials: repairTestimonials(repairs, 50).length,
    revenuePaid: costing.all.totalPaid,
    profit: costing.all.profit,
    paidRepairs: costing.all.count
  };
}
