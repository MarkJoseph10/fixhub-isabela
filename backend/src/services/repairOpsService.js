// Phase 3 repair operations: pure helpers (no DB, no secrets) so every
// feature is unit-testable. Prices/warranty only ever come from admin
// input; nothing here invents a price or a warranty period.

export const ESTIMATE_DISCLAIMER =
  "Estimate lang ito base sa pinili mong service at device. Ang final price ay kukumpirmahin pagkatapos ma-check ang unit, bago magsimula ang repair.";

export const REPAIR_STATUS_STEPS = [
  { key: "received", label: "Natanggap", statuses: ["pending"] },
  { key: "checking", label: "Chine-check", statuses: ["reviewing"] },
  { key: "quote", label: "Quote", statuses: ["quoted", "approved", "rejected"] },
  { key: "scheduled", label: "Naka-schedule", statuses: ["scheduled"] },
  { key: "repairing", label: "Ginagawa", statuses: ["in_progress", "waiting_parts"] },
  { key: "ready", label: "Ready for pickup", statuses: ["ready_for_pickup"] },
  { key: "done", label: "Tapos na", statuses: ["completed"] }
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
  return String(value || "").replace(/\D/g, "").replace(/^63/, "0");
}

export function roundMoney(value) {
  return Math.round(Number(value || 0) * 100) / 100;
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
  const name = trimText(repair?.customerName || repair?.customer?.name) || "ka-FixHub";
  const device = deviceLabel(repair) || "unit mo";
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
    received: `Kumusta ${name}! Natanggap na namin ang ${device} mo dito sa FixHub Isabela, Aurora${ref}. I-check muna namin ang unit, tapos i-message kita sa quote bago magsimula ang repair. Salamat!`,
    checking: `Kumusta ${name}! Chine-check na namin ang ${device} mo${ref}. I-message kita agad pag may quote na, at hindi kami magsisimula ng repair hangga't hindi mo pa naa-approve ang final price.`,
    quote_ready:
      quoteTotal > 0
        ? `Kumusta ${name}! Ready na ang quote para sa ${device} mo${ref}: ${pesoText(quoteTotal)}. Paki-confirm lang kung approve mo na para masimulan namin. Kung may tanong ka, reply ka lang dito.`
        : `Kumusta ${name}! Na-check na namin ang ${device} mo${ref}. I-message ko dito ang final quote, at hindi kami magsisimula hangga't hindi mo pa naa-approve.`,
    waiting_parts: `Kumusta ${name}! Update sa ${device} mo${ref}: naghihintay pa kami ng piyesa. ${eta ? `Target namin matapos bandang ${eta}. ` : ""}I-message kita agad pag dumating na at nasimulan na ulit ang repair. Pasensya na sa paghihintay.`,
    ready_for_pickup: `Kumusta ${name}! Ready for pickup na ang ${device} mo dito sa FixHub Isabela, Aurora${ref}. Dalhin mo lang ang request number mo pag kukunin mo na. Salamat!`,
    warranty_reminder: warrantyEnd
      ? `Kumusta ${name}! Paalala lang: ang warranty ng ${device} mo${ref} ay hanggang ${warrantyEnd}. Pag may napansin kang issue na sakop ng warranty, message mo lang kami dito. Salamat!`
      : `Kumusta ${name}! Tungkol sa warranty ng ${device} mo${ref}: i-confirm namin dito ang detalye ng warranty mo. Message ka lang pag may napansin kang issue. Salamat!`
  };

  return MESSAGE_TEMPLATE_KEYS.map((key) => ({ key, text: templates[key] }));
}

// Most specific admin rate wins: issue keyword match beats device-only,
// which beats service-only. Inactive rates never match.
export function matchEstimateRate(rates = [], { serviceKey = "", deviceType = "", issue = "" } = {}) {
  const service = trimText(serviceKey).toLowerCase();
  const device = trimText(deviceType).toLowerCase();
  const issueText = trimText(issue).toLowerCase();
  let best = null;
  let bestScore = -1;
  for (const rate of rates || []) {
    if (!rate || rate.active === false) continue;
    if (trimText(rate.serviceKey).toLowerCase() !== service) continue;
    const rateDevice = trimText(rate.deviceType).toLowerCase();
    if (rateDevice && device && rateDevice !== device) continue;
    if (rateDevice && !device) continue;
    const keyword = trimText(rate.issueKeyword).toLowerCase();
    if (keyword && !issueText.includes(keyword)) continue;
    const score = (keyword ? 2 : 0) + (rateDevice ? 1 : 0);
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
        "Wala pang naka-set na price range para dito. I-message ang device model at issue, o dalhin ang unit para ma-check; ang final price ay kukumpirmahin pagkatapos ma-check, bago magsimula ang repair."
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
      (sum, part) => sum + Number(part.quantity || 0) * Number(part.cost || 0),
      0
    )
  );
  const laborCharge = roundMoney(repair?.costing?.laborCharge ?? repair?.quote?.laborFee ?? 0);
  const otherCost = roundMoney(repair?.costing?.otherCost ?? 0);
  const quoteTotal = roundMoney(
    Number(repair?.quote?.approvedAmount || 0) ||
      Number(repair?.quote?.laborFee || 0) +
        Number(repair?.quote?.partsFee || 0) +
        Number(repair?.quote?.otherFee || 0)
  );
  const explicitPaid = repair?.costing?.totalPaid;
  const totalPaid = roundMoney(
    explicitPaid !== undefined && explicitPaid !== null && Number(explicitPaid) > 0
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

export function serializeInventoryPart(part) {
  const stock = Number(part?.stock || 0);
  const threshold = Number(part?.lowStockThreshold ?? 1);
  return {
    _id: part?._id,
    name: part?.name || "",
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

function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formula injection from customer-typed fields.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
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
  "name", "compatibleModels", "stock", "cost", "supplierNote", "lowStockThreshold", "lowStock", "active"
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
