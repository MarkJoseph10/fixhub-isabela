// Phase 3 repair operations endpoints. Admin-only except: public
// estimate, public queue display (numbers/status only). Guest tracking
// stays in repairController. Nothing here auto-sends messages.
import { PartInventory } from "../models/PartInventory.js";
import { RepairEstimateRate } from "../models/RepairEstimateRate.js";
import { RepairRequest } from "../models/RepairRequest.js";
import { WalkInQueueEntry } from "../models/WalkInQueueEntry.js";
import { REPAIR_SERVICES, serializeRepairRequest } from "./repairController.js";
import {
  CUSTOMER_CSV_HEADERS,
  INVENTORY_CSV_HEADERS,
  REPAIR_CSV_HEADERS,
  buildEstimate,
  buildJsonBackup,
  buildMessengerTemplates,
  computeRepairCosting,
  computeWarrantyEnd,
  customersFromRepairs,
  inventoryToCsvRows,
  manilaDateKey,
  messengerUrlFromContact,
  estimateRateKey,
  normalizePhone,
  planBackupImport,
  partCompatibilityWarning,
  phoneMatches,
  planStockLink,
  planStockRestore,
  repairsToCsvRows,
  roundMoney,
  serializeInventoryPart,
  serializeQueueEntryAdmin,
  serializeQueueEntryPublic,
  summarizeCosting,
  summarizeRepairStats,
  toCsv,
  validateBackupPayload,
  warrantyStatus
} from "../services/repairOpsService.js";
import {
  ESTIMATE_CHOICES,
  estimateCoverage,
  isDuplicateRate,
  isValidIssueKey,
  issueChoiceFor,
  issueKeyForLegacyKeyword,
  overlappingRates
} from "../services/estimateChoices.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// Stock link/unlink and queue numbering are read-modify-write; on the
// single Render instance a simple chain lock prevents double-deduct,
// double-restock, and duplicate queue numbers from concurrent taps.
// (Multi-instance would need a DB transaction/unique index instead.)
let opsChain = Promise.resolve();
function withOpsLock(handler) {
  return (req, res, next) => {
    const run = () => handler(req, res, next);
    opsChain = opsChain.then(run, run);
  };
}

function trimText(value = "") {
  return String(value || "").trim();
}

function toDateOrNull(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function nonNegative(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    throw new ApiError(400, `${label} must be a number that is not negative`);
  }
  return number;
}

async function loadRepair(id) {
  const repair = id ? await RepairRequest.findById(id) : null;
  if (!repair) throw new ApiError(404, "Repair request not found");
  return repair;
}

function appendTimeline(repair, actor, label, message = "") {
  repair.timeline = [
    ...(repair.timeline || []),
    {
      status: repair.status,
      label,
      message,
      actorUser: actor?._id || null,
      actorName: actor?.name || "",
      actorRole: "admin",
      createdAt: new Date()
    }
  ];
}

// --- 1. Admin-controlled public tracking update (ETA / note / contact) ---
export const updateRepairPublicInfo = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  if ("publicNote" in req.body) repair.publicNote = trimText(req.body.publicNote);
  if ("etaAt" in req.body) {
    repair.etaAt = req.body.etaAt ? toDateOrNull(req.body.etaAt) : null;
    if (req.body.etaAt && !repair.etaAt) throw new ApiError(400, "ETA must be a valid date");
  }
  if ("messengerContact" in req.body) {
    const contact = trimText(req.body.messengerContact);
    if (contact && !messengerUrlFromContact(contact)) {
      throw new ApiError(400, "Messenger contact must be a username or an m.me / facebook.com link");
    }
    repair.messengerContact = contact;
  }
  appendTimeline(repair, req.user, "Tracking update", repair.publicNote || "ETA updated.");
  await repair.save();
  res.json({ message: "Public tracking updated.", repairRequest: serializeRepairRequest(repair, req.user) });
});

// --- 2. English Messenger templates (copy / open link, never auto-send) ---
export const getRepairMessageTemplates = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  res.json({
    templates: buildMessengerTemplates(repair),
    messengerUrl: messengerUrlFromContact(repair.messengerContact),
    contactNumber: repair.contactNumber || "",
    autoSend: false
  });
});

// --- 3. Estimate calculator (public) + admin rates ---
export const getPublicEstimate = asyncHandler(async (req, res) => {
  const serviceKey = trimText(req.body?.serviceKey || req.query?.serviceKey).toLowerCase();
  const rawDevice = trimText(req.body?.deviceType || req.query?.deviceType).toLowerCase();
  // "not_sure" means the customer did not pick a device: only all-device
  // rates may match, same as a blank device.
  const deviceType = rawDevice === "not_sure" ? "" : rawDevice;
  const issueKey = trimText(req.body?.issueKey || req.query?.issueKey).toLowerCase();
  // The only free text in the public estimate is the unit brand/model
  // (MJ, Jan 1). The issue text is derived from the picked choice; a
  // typed issue from an older build is kept only for legacy keyword
  // rate matching when no choice was picked.
  const brand = trimText(req.body?.brand || req.query?.brand).slice(0, 60);
  const model = trimText(req.body?.model || req.query?.model).slice(0, 60);
  const issue = issueKey
    ? issueChoiceFor(serviceKey, issueKey)?.label || ""
    : trimText(req.body?.issue || req.query?.issue);
  if (!REPAIR_SERVICES.some((service) => service.key === serviceKey)) {
    throw new ApiError(400, "Please choose a repair service");
  }
  if (!isValidIssueKey(serviceKey, issueKey)) {
    throw new ApiError(400, "Please choose an issue from the list");
  }
  const rates = await RepairEstimateRate.find({ active: true });
  res.json({
    serviceKey,
    deviceType,
    brand,
    model,
    issue,
    issueKey,
    estimate: buildEstimate(rates, { serviceKey, deviceType, issue, issueKey }),
    services: REPAIR_SERVICES,
    estimateChoices: ESTIMATE_CHOICES
  });
});

function serializeRate(rate) {
  return {
    _id: rate._id,
    serviceKey: rate.serviceKey,
    deviceType: rate.deviceType || "",
    issueKey: rate.issueKey || "",
    issueKeyword: rate.issueKeyword || "",
    minPrice: roundMoney(rate.minPrice),
    maxPrice: roundMoney(rate.maxPrice),
    note: rate.note || "",
    active: rate.active !== false,
    createdAt: rate.createdAt,
    updatedAt: rate.updatedAt
  };
}

function readRateBody(body, existing = {}) {
  const serviceKey = trimText(body.serviceKey ?? existing.serviceKey).toLowerCase();
  if (!REPAIR_SERVICES.some((service) => service.key === serviceKey)) {
    throw new ApiError(400, "Service must be one of the repair services");
  }
  const minPrice = nonNegative(body.minPrice ?? existing.minPrice, "Minimum price");
  const maxPrice = nonNegative(body.maxPrice ?? existing.maxPrice, "Maximum price");
  if (maxPrice < minPrice) throw new ApiError(400, "Maximum price must not be lower than minimum price");
  let issueKey = trimText(body.issueKey ?? existing.issueKey).toLowerCase();
  if (!isValidIssueKey(serviceKey, issueKey)) {
    throw new ApiError(400, "Issue must be one of the choices for that service");
  }
  // Issue type comes from the choices only, never a typed random word
  // (MJ, Jan 1 2027). A supplied keyword is either mapped to its choice
  // or rejected; the only exception is an older rate whose existing
  // keyword is left unchanged while editing, which is preserved as-is.
  let issueKeyword = "";
  if (issueKey) {
    // Derived from the choice so older app builds that send free text
    // can still match it. Any supplied keyword text is ignored.
    issueKeyword = (issueChoiceFor(serviceKey, issueKey)?.keywords || "").split(" ")[0] || "";
  } else {
    const suppliedKeyword = trimText(body.issueKeyword ?? existing.issueKeyword);
    if (suppliedKeyword) {
      const mappedKey = issueKeyForLegacyKeyword(serviceKey, suppliedKeyword);
      if (mappedKey) {
        issueKey = mappedKey;
        issueKeyword = (issueChoiceFor(serviceKey, issueKey)?.keywords || "").split(" ")[0] || "";
      } else if (
        existing.issueKeyword &&
        suppliedKeyword.toLowerCase() === trimText(existing.issueKeyword).toLowerCase()
      ) {
        issueKeyword = trimText(existing.issueKeyword);
      } else {
        throw new ApiError(
          400,
          "Issue must be picked from the issue choices for that service, not typed as a custom word"
        );
      }
    }
  }
  return {
    serviceKey,
    deviceType: trimText(body.deviceType ?? existing.deviceType).toLowerCase(),
    issueKey,
    issueKeyword,
    minPrice,
    maxPrice,
    note: trimText(body.note ?? existing.note),
    active: body.active === undefined ? existing.active !== false : body.active === true || body.active === "true"
  };
}

export const listEstimateRates = asyncHandler(async (_req, res) => {
  const rates = await RepairEstimateRate.find({}).sort({ serviceKey: 1, deviceType: 1 });
  const serialized = rates.map(serializeRate);
  res.json({
    rates: serialized,
    services: REPAIR_SERVICES,
    estimateChoices: ESTIMATE_CHOICES,
    coverage: estimateCoverage(REPAIR_SERVICES, serialized)
  });
});

export const createEstimateRate = asyncHandler(async (req, res) => {
  const body = readRateBody(req.body);
  const existing = await RepairEstimateRate.find({});
  const overlaps = overlappingRates(existing.map(serializeRate), body);
  const rate = await RepairEstimateRate.create(body);
  res.status(201).json({
    message: "Estimate rate saved.",
    rate: serializeRate(rate),
    overlapWarning: overlaps.length
      ? "This rate overlaps an existing active rate. The more specific rate wins for customers."
      : ""
  });
});

// Starter-template bulk save: admin fills prices for as many template rows
// as he wants; blank rows never reach here, exact duplicates are skipped
// (never overwritten), and every price is admin-entered.
export const bulkCreateEstimateRates = asyncHandler(async (req, res) => {
  const rows = Array.isArray(req.body?.rates) ? req.body.rates : [];
  if (!rows.length) throw new ApiError(400, "Fill in at least one price range first");
  if (rows.length > 100) throw new ApiError(400, "Too many rates in one save");
  const bodies = rows.map((row) => readRateBody(row));
  const existing = (await RepairEstimateRate.find({})).map(serializeRate);
  const created = [];
  let skippedDuplicates = 0;
  let overlapCount = 0;
  for (const body of bodies) {
    if ([...existing, ...created].some((rate) => isDuplicateRate(rate, body))) {
      skippedDuplicates += 1;
      continue;
    }
    if (overlappingRates([...existing, ...created], body).length) overlapCount += 1;
    const rate = serializeRate(await RepairEstimateRate.create(body));
    created.push(rate);
  }
  res.status(201).json({
    message: `Saved ${created.length} estimate rate(s)${skippedDuplicates ? `, skipped ${skippedDuplicates} duplicate(s)` : ""}.`,
    created,
    skippedDuplicates,
    overlapCount
  });
});

export const updateEstimateRate = asyncHandler(async (req, res) => {
  const rate = await RepairEstimateRate.findById(req.params.rateId);
  if (!rate) throw new ApiError(404, "Estimate rate not found");
  Object.assign(rate, readRateBody(req.body, rate));
  await rate.save();
  res.json({ message: "Estimate rate updated.", rate: serializeRate(rate) });
});

export const deleteEstimateRate = asyncHandler(async (req, res) => {
  const rate = await RepairEstimateRate.findById(req.params.rateId);
  if (!rate) throw new ApiError(404, "Estimate rate not found");
  await RepairEstimateRate.deleteOne({ _id: rate._id });
  res.json({ message: "Estimate rate deleted." });
});

// --- 4. Parts inventory + link part to repair (stock deduction) ---
function readPartBody(body, existing = {}) {
  const name = trimText(body.name ?? existing.name);
  if (!name) throw new ApiError(400, "Part name is required");
  const models = body.compatibleModels ?? existing.compatibleModels ?? [];
  return {
    name,
    variant: trimText(body.variant ?? existing.variant),
    compatibleModels: (Array.isArray(models) ? models : String(models).split(","))
      .map((model) => trimText(model))
      .filter(Boolean),
    stock: Math.floor(nonNegative(body.stock ?? existing.stock ?? 0, "Stock")),
    cost: roundMoney(nonNegative(body.cost ?? existing.cost ?? 0, "Cost")),
    supplierNote: trimText(body.supplierNote ?? existing.supplierNote),
    lowStockThreshold: Math.floor(
      nonNegative(body.lowStockThreshold ?? existing.lowStockThreshold ?? 1, "Low stock threshold")
    ),
    active: body.active === undefined ? existing.active !== false : body.active === true || body.active === "true"
  };
}

export const listInventory = asyncHandler(async (req, res) => {
  const parts = await PartInventory.find({}).sort({ name: 1 });
  const query = trimText(req.query.q).toLowerCase();
  const filtered = query
    ? parts.filter(
        (part) =>
          part.name.toLowerCase().includes(query) ||
          (part.variant || "").toLowerCase().includes(query) ||
          (part.compatibleModels || []).some((model) => model.toLowerCase().includes(query))
      )
    : parts;
  res.json({
    parts: filtered.map(serializeInventoryPart),
    lowStockCount: filtered.filter((part) => serializeInventoryPart(part).lowStock && part.active !== false).length
  });
});

export const createInventoryPart = asyncHandler(async (req, res) => {
  const part = await PartInventory.create(readPartBody(req.body));
  res.status(201).json({ message: "Part added to inventory.", part: serializeInventoryPart(part) });
});

export const updateInventoryPart = asyncHandler(async (req, res) => {
  const part = await PartInventory.findById(req.params.partId);
  if (!part) throw new ApiError(404, "Inventory part not found");
  Object.assign(part, readPartBody(req.body, part));
  await part.save();
  res.json({ message: "Inventory part updated.", part: serializeInventoryPart(part) });
});

export const deleteInventoryPart = asyncHandler(async (req, res) => {
  const part = await PartInventory.findById(req.params.partId);
  if (!part) throw new ApiError(404, "Inventory part not found");
  await PartInventory.deleteOne({ _id: part._id });
  res.json({ message: "Inventory part deleted. Repairs that used it keep their cost record." });
});

export const linkInventoryPartToRepair = withOpsLock(asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  const part = await PartInventory.findById(trimText(req.body.inventoryPartId));
  if (!part) throw new ApiError(404, "Inventory part not found");
  const quantity = Math.floor(nonNegative(req.body.quantity ?? 1, "Quantity"));
  const plan = planStockLink(part, quantity);
  if (!plan.ok) throw new ApiError(409, plan.error);
  const compatibilityWarning = partCompatibilityWarning(part, repair.device);
  part.stock = plan.newStock;
  await part.save();
  repair.partsUsed = [
    ...(repair.partsUsed || []),
    {
      name: part.name,
      quantity,
      cost: roundMoney(part.cost),
      note: [trimText(req.body.note), part.variant ? `Variant: ${part.variant}` : ""].filter(Boolean).join(" - "),
      linkedProduct: null,
      inventoryPartId: String(part._id),
      stockDeducted: true
    }
  ];
  appendTimeline(repair, req.user, "Part used", `${part.name} x${quantity} linked from inventory.`);
  await repair.save();
  res.json({
    message: `${part.name} linked and stock deducted.`,
    compatibilityWarning,
    repairRequest: serializeRepairRequest(repair, req.user),
    part: serializeInventoryPart(part)
  });
}));

export const unlinkRepairPart = withOpsLock(asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  const partEntryId = trimText(req.params.partEntryId);
  const entry = (repair.partsUsed || []).find((part) => String(part._id) === partEntryId);
  if (!entry) throw new ApiError(404, "Part entry not found on this repair");
  if (entry.stockDeducted && entry.inventoryPartId) {
    const inventoryPart = await PartInventory.findById(entry.inventoryPartId);
    if (inventoryPart) {
      inventoryPart.stock = planStockRestore(inventoryPart, entry).newStock;
      await inventoryPart.save();
    }
  }
  repair.partsUsed = (repair.partsUsed || []).filter((part) => String(part._id) !== partEntryId);
  appendTimeline(repair, req.user, "Part removed", `${entry.name} removed; stock restored if it was deducted.`);
  await repair.save();
  res.json({ message: "Part removed from repair.", repairRequest: serializeRepairRequest(repair, req.user) });
}));

// --- 5. Job costing / profit ---
export const updateRepairCosting = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  const current = repair.costing || {};
  repair.costing = {
    laborCharge:
      req.body.laborCharge === undefined || req.body.laborCharge === ""
        ? current.laborCharge ?? null
        : roundMoney(nonNegative(req.body.laborCharge, "Labor charge")),
    otherCost:
      req.body.otherCost === undefined
        ? Number(current.otherCost || 0)
        : roundMoney(nonNegative(req.body.otherCost, "Other cost")),
    totalPaid:
      req.body.totalPaid === undefined || req.body.totalPaid === ""
        ? current.totalPaid ?? null
        : roundMoney(nonNegative(req.body.totalPaid, "Total paid")),
    paidAt:
      req.body.paidAt === undefined
        ? current.paidAt || null
        : req.body.paidAt
          ? toDateOrNull(req.body.paidAt)
          : null,
    note: req.body.note === undefined ? current.note || "" : trimText(req.body.note)
  };
  if (req.body.paidAt && !repair.costing.paidAt) throw new ApiError(400, "Paid date must be a valid date");
  if (Number(repair.costing.totalPaid || 0) > 0 && !repair.costing.paidAt) {
    repair.costing.paidAt = new Date();
  }
  await repair.save();
  res.json({
    message: "Job costing saved.",
    costing: computeRepairCosting(repair),
    repairRequest: serializeRepairRequest(repair, req.user)
  });
});

export const getCostingSummary = asyncHandler(async (_req, res) => {
  const repairs = await RepairRequest.find({}).sort({ createdAt: -1 });
  const activeWarranties = repairs
    .filter((repair) => warrantyStatus(repair).underWarranty)
    .map((repair) => ({
      _id: repair._id,
      requestNumber: repair.requestNumber,
      customerName: repair.customerName || repair.customer?.name || "",
      device: repair.device,
      warranty: { ...warrantyStatus(repair), durationDays: Number(repair.warranty?.durationDays || 0) }
    }))
    .sort((a, b) => new Date(a.warranty.expiresAt) - new Date(b.warranty.expiresAt));
  res.json({
    summary: summarizeCosting(repairs),
    stats: summarizeRepairStats(repairs),
    activeWarranties,
    repairs: repairs.map((repair) => ({
      _id: repair._id,
      requestNumber: repair.requestNumber,
      status: repair.status,
      customerName: repair.customerName || repair.customer?.name || "",
      device: repair.device,
      costing: computeRepairCosting(repair),
      warranty: { ...warrantyStatus(repair), durationDays: Number(repair.warranty?.durationDays || 0) },
      createdAt: repair.createdAt,
      completedAt: repair.completedAt
    }))
  });
});

// --- 6. Warranty tracking ---
const WARRANTY_CLAIM_STATUSES = new Set(["none", "claimed", "approved", "rejected", "resolved"]);

export const updateRepairWarranty = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  const current = repair.warranty || {};
  const startsAt =
    req.body.startsAt === undefined ? current.startsAt || null : toDateOrNull(req.body.startsAt);
  let expiresAt =
    req.body.expiresAt === undefined ? current.expiresAt || null : toDateOrNull(req.body.expiresAt);
  const durationDays =
    req.body.durationDays === undefined
      ? Number(current.durationDays || 0)
      : Math.floor(nonNegative(req.body.durationDays, "Warranty days"));
  if (req.body.startsAt && !startsAt) throw new ApiError(400, "Warranty start must be a valid date");
  if (req.body.expiresAt && !expiresAt) throw new ApiError(400, "Warranty end must be a valid date");
  // Recompute the end when admin explicitly sets days (or a new start
  // with existing days); an explicit expiresAt always wins. Explicit
  // 0 days with no explicit end clears the warranty window.
  if (req.body.expiresAt === undefined && (req.body.durationDays !== undefined || req.body.startsAt !== undefined)) {
    expiresAt = computeWarrantyEnd(startsAt, durationDays);
  } else if (!expiresAt && startsAt && durationDays > 0) {
    expiresAt = computeWarrantyEnd(startsAt, durationDays);
  }
  if (startsAt && expiresAt && expiresAt < startsAt) {
    throw new ApiError(400, "Warranty end must not be before warranty start");
  }
  const claimStatus = trimText(req.body.claimStatus ?? current.claimStatus ?? "none").toLowerCase();
  if (!WARRANTY_CLAIM_STATUSES.has(claimStatus)) throw new ApiError(400, "Invalid warranty claim status");
  repair.warranty = {
    durationDays,
    startsAt,
    expiresAt,
    claimStatus,
    claimNote: req.body.claimNote === undefined ? current.claimNote || "" : trimText(req.body.claimNote),
    claimedAt:
      claimStatus !== "none" && claimStatus !== current.claimStatus
        ? new Date()
        : current.claimedAt || null,
    note: req.body.note === undefined ? current.note || "" : trimText(req.body.note)
  };
  appendTimeline(repair, req.user, "Warranty updated", expiresAt ? `Warranty until ${expiresAt.toISOString().slice(0, 10)}.` : "Warranty details updated.");
  await repair.save();
  res.json({ message: "Warranty saved.", repairRequest: serializeRepairRequest(repair, req.user) });
});

// --- 7. Before/after photos + consent flag ---
// The UI adds photos with Add picture / Take photo buttons through the
// repair attachments upload. The link endpoint below stays only for
// API compatibility with older clients; no screen shows a photo-link
// field anymore, and link-based photos already stored still display.
export const addRepairPhotoLink = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  const kind = trimText(req.body.kind).toLowerCase();
  const url = trimText(req.body.url);
  if (!["before", "after"].includes(kind)) throw new ApiError(400, "Photo kind must be before or after");
  if (!/^https?:\/\/\S+$/i.test(url)) throw new ApiError(400, "Photo link must be an http(s) URL");
  const field = kind === "before" ? "beforeRepairAttachments" : "afterRepairAttachments";
  repair[field] = [
    ...(repair[field] || []),
    { type: "image", url, originalName: trimText(req.body.caption), mimeType: "", sizeBytes: 0, publicId: "" }
  ];
  appendTimeline(repair, req.user, "Photo added", `${kind === "before" ? "Before" : "After"} photo linked.`);
  await repair.save();
  res.json({ message: "Photo linked.", repairRequest: serializeRepairRequest(repair, req.user) });
});

export const removeRepairPhoto = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  const kind = trimText(req.body.kind).toLowerCase();
  const url = trimText(req.body.url);
  if (!["before", "after"].includes(kind)) throw new ApiError(400, "Photo kind must be before or after");
  if (!url) throw new ApiError(400, "Choose a photo to remove");
  const field = kind === "before" ? "beforeRepairAttachments" : "afterRepairAttachments";
  const items = repair[field] || [];
  const index = items.findIndex((item) => item?.url === url);
  if (index === -1) throw new ApiError(404, "That photo is no longer on this repair");
  repair[field] = items.filter((_, i) => i !== index);
  appendTimeline(repair, req.user, "Photo removed", `${kind === "before" ? "Before" : "After"} photo removed.`);
  await repair.save();
  res.json({ message: "Photo removed.", repairRequest: serializeRepairRequest(repair, req.user) });
});

export const updateRepairPhotoConsent = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  repair.photoConsent = {
    granted: req.body.granted === true || req.body.granted === "true",
    note: trimText(req.body.note),
    updatedAt: new Date()
  };
  await repair.save();
  res.json({
    message: repair.photoConsent.granted
      ? "Consent recorded: before/after photos can show on public tracking."
      : "Consent off: before/after photos stay private.",
    repairRequest: serializeRepairRequest(repair, req.user)
  });
});

// --- 8. Walk-in queue ---
export const getPublicQueue = asyncHandler(async (_req, res) => {
  const dateKey = manilaDateKey();
  const entries = await WalkInQueueEntry.find({ dateKey }).sort({ queueNumber: 1 });
  const visible = entries.filter((entry) => entry.status !== "cancelled");
  res.json({
    dateKey,
    nowServing: visible.filter((entry) => entry.status === "serving").map(serializeQueueEntryPublic),
    waiting: visible.filter((entry) => entry.status === "waiting").map(serializeQueueEntryPublic),
    done: visible.filter((entry) => entry.status === "done").map(serializeQueueEntryPublic)
  });
});

export const listAdminQueue = asyncHandler(async (req, res) => {
  const dateKey = trimText(req.query.dateKey) || manilaDateKey();
  const entries = await WalkInQueueEntry.find({ dateKey }).sort({ queueNumber: 1 });
  res.json({ dateKey, entries: entries.map(serializeQueueEntryAdmin) });
});

export const createQueueEntry = withOpsLock(asyncHandler(async (req, res) => {
  const dateKey = manilaDateKey();
  const todays = await WalkInQueueEntry.find({ dateKey });
  const queueNumber = todays.reduce((max, entry) => Math.max(max, Number(entry.queueNumber || 0)), 0) + 1;
  const entry = await WalkInQueueEntry.create({
    queueNumber,
    dateKey,
    status: "waiting",
    serviceLabel: trimText(req.body.serviceLabel),
    deviceType: trimText(req.body.deviceType),
    customerName: trimText(req.body.customerName),
    contactNumber: trimText(req.body.contactNumber),
    note: trimText(req.body.note),
    repairRequest: trimText(req.body.repairRequestId) || null
  });
  res.status(201).json({ message: `Queue number ${queueNumber} issued.`, entry: serializeQueueEntryAdmin(entry) });
}));

export const updateQueueEntry = asyncHandler(async (req, res) => {
  const entry = await WalkInQueueEntry.findById(req.params.entryId);
  if (!entry) throw new ApiError(404, "Queue entry not found");
  if (req.body.status !== undefined) {
    const status = trimText(req.body.status).toLowerCase();
    if (!["waiting", "serving", "done", "cancelled"].includes(status)) {
      throw new ApiError(400, "Invalid queue status");
    }
    entry.status = status;
    if (status === "serving" && !entry.servedAt) entry.servedAt = new Date();
    if (status === "done") entry.doneAt = new Date();
  }
  if (req.body.serviceLabel !== undefined) entry.serviceLabel = trimText(req.body.serviceLabel);
  if (req.body.note !== undefined) entry.note = trimText(req.body.note);
  await entry.save();
  res.json({ message: "Queue updated.", entry: serializeQueueEntryAdmin(entry) });
});

// --- 9. Repeat customer by phone ---
export const searchCustomerByPhone = asyncHandler(async (req, res) => {
  const phone = normalizePhone(req.query.phone);
  if (phone.length < 7) throw new ApiError(400, "Enter at least 7 digits of the phone number");
  const repairs = await RepairRequest.find({}).sort({ createdAt: -1 });
  const matches = repairs.filter(
    (repair) => phoneMatches(repair.contactNumber, phone) || phoneMatches(repair.alternateContact, phone)
  );
  res.json({
    phone,
    count: matches.length,
    totalPaid: roundMoney(matches.reduce((sum, repair) => sum + computeRepairCosting(repair).totalPaid, 0)),
    repairs: matches.map((repair) => serializeRepairRequest(repair, req.user))
  });
});

// --- 10. CSV backup export ---
export const exportCsv = asyncHandler(async (req, res) => {
  const kind = trimText(req.params.kind).toLowerCase();
  if (kind === "json") {
    // Full JSON backup through the existing admin export route.
    // Pickup codes/secrets are stripped in buildJsonBackup.
    const [repairs, inventory, estimateRates] = await Promise.all([
      RepairRequest.find({}).sort({ createdAt: -1 }),
      PartInventory.find({}).sort({ name: 1 }),
      RepairEstimateRate.find({})
    ]);
    const backup = buildJsonBackup({ repairs, inventory, estimateRates });
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="fixhub-backup-${manilaDateKey()}.json"`);
    res.send(JSON.stringify(backup, null, 2));
    return;
  }
  let csv;
  if (kind === "repairs") {
    const repairs = await RepairRequest.find({}).sort({ createdAt: -1 });
    csv = toCsv(REPAIR_CSV_HEADERS, repairsToCsvRows(repairs));
  } else if (kind === "customers") {
    const repairs = await RepairRequest.find({});
    const rows = customersFromRepairs(repairs).map((customer) => ({
      ...customer,
      requestNumbers: customer.requestNumbers.join("; ")
    }));
    csv = toCsv(CUSTOMER_CSV_HEADERS, rows);
  } else if (kind === "inventory") {
    const parts = await PartInventory.find({}).sort({ name: 1 });
    csv = toCsv(INVENTORY_CSV_HEADERS, inventoryToCsvRows(parts));
  } else {
    throw new ApiError(404, "Export must be repairs, customers, inventory, or json");
  }
  const filename = `fixhub-${kind}-${manilaDateKey()}.csv`;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csv);
});

// --- 11. Backup import: dry-run first, then create-missing only ---
// Restoring must never overwrite/delete live records: existing repairs,
// parts, and estimate rates are skipped. Admin reviews the dry-run
// report, then confirms the import of the same file.
export const dryRunBackupImport = asyncHandler(async (req, res) => {
  const payload = req.body?.backup ?? req.body;
  const [repairs, inventory] = await Promise.all([
    RepairRequest.find({}),
    PartInventory.find({})
  ]);
  const report = validateBackupPayload(payload, {
    requestNumbers: repairs.map((repair) => repair.requestNumber).filter(Boolean),
    partKeys: inventory.map((part) => `${part.name || ""}|${part.variant || ""}`)
  });
  res.status(report.valid ? 200 : 400).json({
    message: report.valid
      ? "Backup file is valid. Dry-run only: nothing was imported, overwritten, or deleted."
      : "Backup file did not pass validation. Nothing was imported.",
    report
  });
});

export const importBackupCreateMissing = asyncHandler(async (req, res) => {
  const payload = req.body?.backup ?? req.body;
  const [repairs, inventory, estimateRates] = await Promise.all([
    RepairRequest.find({}),
    PartInventory.find({}),
    RepairEstimateRate.find({})
  ]);
  const { report, create } = planBackupImport(payload, {
    requestNumbers: repairs.map((repair) => repair.requestNumber).filter(Boolean),
    partKeys: inventory.map((part) => `${part.name || ""}|${part.variant || ""}`),
    rateKeys: estimateRates.map((rate) => estimateRateKey(rate))
  });
  if (!report.valid) {
    res.status(400).json({ message: "Backup file did not pass validation. Nothing was imported.", report });
    return;
  }
  const created = { repairs: 0, inventory: 0, estimateRates: 0 };
  const failed = [];
  const jobs = [
    ["repairs", RepairRequest, create.repairs, (r) => r.requestNumber],
    ["inventory", PartInventory, create.inventory, (r) => r.name],
    ["estimateRates", RepairEstimateRate, create.estimateRates, (r) => r.serviceKey]
  ];
  for (const [kind, Model, records, label] of jobs) {
    for (const record of records) {
      try {
        await Model.create(record);
        created[kind] += 1;
      } catch (error) {
        failed.push(`${kind} ${label(record) || ""}: ${error.message}`.trim());
      }
    }
  }
  res.json({
    message: `Import done. Created ${created.repairs} repair(s), ${created.inventory} part(s), ${created.estimateRates} estimate rate(s). Existing records were skipped, nothing was overwritten or deleted.`,
    report,
    created,
    failed
  });
});

// --- Phase 2 booking confirmation (admin-only, marked section) ----------
// Confirmation / no-show / deposit state for a repair booking. Admin sets
// these after messaging the customer; nothing is auto-sent and no deposit
// amount is ever assumed (depositAmount stays null unless admin enters
// the exact amount agreed). Guest booking itself is untouched.
export const BOOKING_CONFIRMATION_STATUSES = [
  "unconfirmed",
  "confirmed",
  "no_show",
  "cancelled_by_customer"
];
export const BOOKING_DEPOSIT_STATUSES = ["none", "requested", "received", "refunded"];

// Pure partial-update validation, unit-tested in phase2-anti-bogus.test.js.
export function validateBookingConfirmation(body = {}, existing = {}, now = new Date()) {
  const fields = ["bookingConfirmationStatus", "depositStatus", "depositAmount", "confirmedAt"];
  if (!fields.some((field) => field in body)) {
    throw new ApiError(
      400,
      "Send at least one of bookingConfirmationStatus, depositStatus, depositAmount, confirmedAt"
    );
  }
  const patch = {};

  if ("bookingConfirmationStatus" in body) {
    const status = trimText(body.bookingConfirmationStatus);
    if (!BOOKING_CONFIRMATION_STATUSES.includes(status)) {
      throw new ApiError(
        400,
        `bookingConfirmationStatus must be one of: ${BOOKING_CONFIRMATION_STATUSES.join(", ")}`
      );
    }
    patch.bookingConfirmationStatus = status;
  }

  if ("depositStatus" in body) {
    const status = trimText(body.depositStatus);
    if (!BOOKING_DEPOSIT_STATUSES.includes(status)) {
      throw new ApiError(400, `depositStatus must be one of: ${BOOKING_DEPOSIT_STATUSES.join(", ")}`);
    }
    patch.depositStatus = status;
  }

  if ("depositAmount" in body) {
    const raw = body.depositAmount;
    if (raw === null || raw === "") {
      patch.depositAmount = null;
    } else {
      const amount = Number(raw);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new ApiError(400, "depositAmount must be a positive amount, or empty if no amount was agreed");
      }
      patch.depositAmount = Math.round(amount * 100) / 100;
    }
  }

  if ("confirmedAt" in body) {
    if (body.confirmedAt === null || body.confirmedAt === "") {
      patch.confirmedAt = null;
    } else {
      const date = toDateOrNull(body.confirmedAt);
      if (!date) throw new ApiError(400, "confirmedAt must be a valid date");
      patch.confirmedAt = date;
    }
  }

  // Confirming stamps confirmedAt (unless admin sent an explicit time);
  // resetting to unconfirmed clears it. no_show / cancelled keep the
  // original confirmedAt as history.
  if (patch.bookingConfirmationStatus === "confirmed" && !("confirmedAt" in patch)) {
    patch.confirmedAt = existing.confirmedAt ? new Date(existing.confirmedAt) : now;
  }
  if (patch.bookingConfirmationStatus === "unconfirmed" && !("confirmedAt" in patch)) {
    patch.confirmedAt = null;
  }
  // Deposit state "none" with a leftover amount is contradictory.
  if (patch.depositStatus === "none" && !("depositAmount" in patch)) {
    patch.depositAmount = null;
  }
  return patch;
}

export function serializeBookingConfirmation(repair) {
  return {
    bookingConfirmationStatus: repair.bookingConfirmationStatus || "unconfirmed",
    depositStatus: repair.depositStatus || "none",
    depositAmount:
      repair.depositAmount === null || repair.depositAmount === undefined
        ? null
        : Number(repair.depositAmount),
    confirmedAt: repair.confirmedAt ? new Date(repair.confirmedAt).toISOString() : null
  };
}

export const updateRepairBookingConfirmation = asyncHandler(async (req, res) => {
  const repair = await loadRepair(req.params.id);
  const patch = validateBookingConfirmation(req.body || {}, repair);
  Object.assign(repair, patch);
  appendTimeline(
    repair,
    req.user,
    "Booking confirmation",
    `Confirmation: ${repair.bookingConfirmationStatus}. Deposit: ${repair.depositStatus}` +
      `${repair.depositAmount ? ` (${repair.depositAmount})` : ""}.`
  );
  await repair.save();
  res.json({
    message: "Booking confirmation updated.",
    // Booking fields ride alongside repairRequest because
    // serializeRepairRequest (repairController.js, outside this phase's
    // ownership) does not include them yet.
    booking: serializeBookingConfirmation(repair),
    repairRequest: serializeRepairRequest(repair, req.user)
  });
});
