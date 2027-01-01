import crypto from "crypto";
import { Schema, defineModel, ObjectId, Mixed } from "../db/model.js";

function generateRepairRequestNumber() {
  const now = new Date();
  const dateStamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const randomChunk = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `RPR-${dateStamp}-${randomChunk}`;
}

const repairAttachmentSchema = new Schema(
  {
    type: {
      type: String,
      enum: ["image", "video"],
      required: true
    },
    url: {
      type: String,
      required: true
    },
    originalName: {
      type: String,
      default: ""
    },
    mimeType: {
      type: String,
      default: ""
    },
    sizeBytes: {
      type: Number,
      default: 0
    },
    publicId: {
      type: String,
      default: ""
    },
    width: {
      type: Number,
      default: null
    },
    height: {
      type: Number,
      default: null
    },
    durationSeconds: {
      type: Number,
      default: 0
    }
  },
  { _id: true }
);

const repairDeviceSchema = new Schema(
  {
    type: {
      type: String,
      required: true,
      trim: true
    },
    brand: {
      type: String,
      default: "",
      trim: true
    },
    model: {
      type: String,
      default: "",
      trim: true
    },
    serialNumber: {
      type: String,
      default: "",
      trim: true
    },
    color: {
      type: String,
      default: "",
      trim: true
    },
    accessories: {
      type: String,
      default: "",
      trim: true
    }
  },
  { _id: false }
);

const repairTimelineEntrySchema = new Schema(
  {
    status: {
      type: String,
      required: true,
      trim: true
    },
    label: {
      type: String,
      required: true,
      trim: true
    },
    message: {
      type: String,
      default: "",
      trim: true
    },
    actorUser: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    actorName: {
      type: String,
      default: "",
      trim: true
    },
    actorRole: {
      type: String,
      enum: ["admin", "customer", "seller", "technician", "system"],
      default: "system"
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: true }
);

const repairAuditEntrySchema = new Schema(
  {
    action: {
      type: String,
      required: true,
      trim: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    message: {
      type: String,
      required: true,
      trim: true
    },
    actorUser: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    actorName: {
      type: String,
      default: "",
      trim: true
    },
    actorRole: {
      type: String,
      enum: ["admin", "customer", "seller", "technician", "system"],
      default: "system"
    },
    metadata: {
      type: Mixed,
      default: {}
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: true }
);

const repairQuoteSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["none", "pending_customer", "approved", "rejected"],
      default: "none"
    },
    laborFee: {
      type: Number,
      default: 0
    },
    partsFee: {
      type: Number,
      default: 0
    },
    otherFee: {
      type: Number,
      default: 0
    },
    approvedAmount: {
      type: Number,
      default: 0
    },
    // Explicit free/warranty quote: total 0 is only allowed with this
    // flag plus a reason (booking audit gap 6).
    isFreeQuote: {
      type: Boolean,
      default: false
    },
    freeReason: {
      type: String,
      default: "",
      trim: true
    },
    estimatedCompletionAt: {
      type: Date,
      default: null
    },
    notes: {
      type: String,
      default: "",
      trim: true
    },
    preparedBy: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    preparedByRole: {
      type: String,
      enum: ["admin", "seller", "technician", null],
      default: null
    },
    preparedAt: {
      type: Date,
      default: null
    },
    customerRespondedAt: {
      type: Date,
      default: null
    },
    customerResponseNote: {
      type: String,
      default: "",
      trim: true
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "pending", "paid", "waived"],
      default: "unpaid"
    },
    paymentMethod: {
      type: String,
      enum: ["cash", "gcash", "maya", "bank_transfer", "paypal", "stripe", ""],
      default: ""
    },
    paymentReference: {
      type: String,
      default: "",
      trim: true
    },
    paidAt: {
      type: Date,
      default: null
    }
  },
  { _id: false }
);

const repairSlotSchema = new Schema(
  {
    label: {
      type: String,
      default: "",
      trim: true
    },
    startAt: {
      type: Date,
      required: true
    },
    endAt: {
      type: Date,
      default: null
    },
    status: {
      type: String,
      enum: ["available", "booked", "cancelled", "unavailable"],
      default: "available"
    },
    note: {
      type: String,
      default: "",
      trim: true
    },
    createdBy: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    createdByRole: {
      type: String,
      enum: ["admin", "seller", "technician", null],
      default: null
    },
    bookedBy: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    bookedAt: {
      type: Date,
      default: null
    },
    cancelledAt: {
      type: Date,
      default: null
    },
    updatedAt: {
      type: Date,
      default: null
    }
  },
  { _id: true }
);

const repairPartSchema = new Schema(
  {
    name: {
      type: String,
      default: "",
      trim: true
    },
    quantity: {
      type: Number,
      default: 1
    },
    cost: {
      type: Number,
      default: 0
    },
    note: {
      type: String,
      default: "",
      trim: true
    },
    linkedProduct: {
      type: ObjectId,
      ref: "Product",
      default: null
    },
    // Phase 3: inventory part linked to this repair. Stock is deducted
    // once when linked (stockDeducted) and restored if the part is removed.
    inventoryPartId: {
      type: String,
      default: "",
      trim: true
    },
    stockDeducted: {
      type: Boolean,
      default: false
    }
  },
  { _id: true }
);

const repairWarrantySchema = new Schema(
  {
    durationDays: {
      type: Number,
      default: 0
    },
    // Phase 3: explicit admin-entered warranty window and claim state.
    // No default period is ever invented in code.
    startsAt: {
      type: Date,
      default: null
    },
    expiresAt: {
      type: Date,
      default: null
    },
    claimStatus: {
      type: String,
      enum: ["none", "claimed", "approved", "rejected", "resolved"],
      default: "none"
    },
    claimNote: {
      type: String,
      default: "",
      trim: true
    },
    claimedAt: {
      type: Date,
      default: null
    },
    note: {
      type: String,
      default: "",
      trim: true
    }
  },
  { _id: false }
);

const repairCostingSchema = new Schema(
  {
    laborCharge: { type: Number, default: null },
    otherCost: { type: Number, default: 0 },
    totalPaid: { type: Number, default: null },
    paidAt: { type: Date, default: null },
    note: { type: String, default: "", trim: true }
  },
  { _id: false }
);

const repairPhotoConsentSchema = new Schema(
  {
    granted: { type: Boolean, default: false },
    note: { type: String, default: "", trim: true },
    updatedAt: { type: Date, default: null }
  },
  { _id: false }
);

const repairRatingSchema = new Schema(
  {
    rating: {
      type: Number,
      min: 1,
      max: 5,
      default: null
    },
    comment: {
      type: String,
      default: "",
      trim: true
    },
    createdAt: {
      type: Date,
      default: null
    }
  },
  { _id: false }
);

const repairDisputeSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["none", "open", "resolved"],
      default: "none"
    },
    reason: {
      type: String,
      default: "",
      trim: true
    },
    message: {
      type: String,
      default: "",
      trim: true
    },
    openedBy: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    openedByRole: {
      type: String,
      enum: ["admin", "customer", "seller", "technician", null],
      default: null
    },
    openedAt: {
      type: Date,
      default: null
    },
    resolvedBy: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    resolvedAt: {
      type: Date,
      default: null
    },
    resolutionNote: {
      type: String,
      default: "",
      trim: true
    }
  },
  { _id: false }
);

const repairAssignmentSchema = new Schema(
  {
    // Phase 1 technician assignment (Jan 1, 2027): admin assigns to
    // Me (admin), a Technician, or leaves Unassigned. No technician is
    // required; unassigned/admin jobs keep the solo workflow.
    assigneeType: { type: String, enum: ["unassigned", "admin", "technician"], default: "unassigned" },
    technician: { type: ObjectId, ref: "User", default: null },
    assignedBy: { type: ObjectId, ref: "User", default: null },
    assignedAt: { type: Date, default: null },
    responseStatus: { type: String, enum: ["none", "pending", "accepted", "declined", "not_required"], default: "none" },
    respondedAt: { type: Date, default: null },
    declineReason: { type: String, default: "", trim: true },
    responseDeadlineAt: { type: Date, default: null },
    deadlineAt: { type: Date, default: null },
    // Customer contact stays hidden from the technician unless admin
    // explicitly shares it for this job.
    shareCustomerContact: { type: Boolean, default: false },
    history: {
      type: [new Schema({
        action: { type: String, default: "", trim: true },
        assigneeType: { type: String, default: "unassigned" },
        technician: { type: ObjectId, ref: "User", default: null },
        technicianName: { type: String, default: "", trim: true },
        actorUser: { type: ObjectId, ref: "User", default: null },
        actorName: { type: String, default: "", trim: true },
        actorRole: { type: String, default: "system" },
        note: { type: String, default: "", trim: true },
        createdAt: { type: Date, default: Date.now }
      }, { _id: true })],
      default: []
    }
  },
  { _id: false }
);

const repairFinalApprovalSchema = new Schema(
  {
    status: { type: String, enum: ["none", "pending", "approved", "sent_back"], default: "none" },
    submittedBy: { type: ObjectId, ref: "User", default: null },
    submittedAt: { type: Date, default: null },
    workNotes: { type: String, default: "", trim: true },
    reviewedBy: { type: ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: "", trim: true },
    amountCollected: { type: Number, default: null },
    partsCost: { type: Number, default: null },
    netAmount: { type: Number, default: null },
    technicianShare: { type: Number, default: null },
    fixhubShare: { type: Number, default: null },
    commissionType: { type: String, enum: ["percent", "fixed", ""], default: "" },
    commissionValue: { type: Number, default: null },
    payoutStatus: { type: String, enum: ["not_applicable", "unpaid", "paid"], default: "not_applicable" },
    payoutPaidAt: { type: Date, default: null },
    payoutReference: { type: String, default: "", trim: true }
  },
  { _id: false }
);

const repairProcessHistoryEntrySchema = new Schema(
  {
    action: { type: String, required: true, trim: true },
    fromStatus: { type: String, default: "", trim: true },
    toStatus: { type: String, default: "", trim: true },
    step: { type: String, default: "", trim: true },
    reason: { type: String, default: "", trim: true },
    summary: { type: String, default: "", trim: true },
    actorUser: { type: ObjectId, ref: "User", default: null },
    actorName: { type: String, default: "", trim: true },
    actorRole: {
      type: String,
      enum: ["admin", "customer", "seller", "technician", "system"],
      default: "system"
    },
    irreversible: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: true }
);

const repairRequestSchema = new Schema(
  {
    requestNumber: {
      type: String,
      unique: true,
      sparse: true,
      trim: true
    },
    customer: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    // Phase 2 (repair-only): public booking without an account stores the
    // walk-in name here; account bookings keep using the customer ref.
    customerName: {
      type: String,
      default: "",
      trim: true
    },
    seller: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    assignedBy: {
      type: ObjectId,
      ref: "User",
      default: null
    },
    assignment: {
      type: repairAssignmentSchema,
      default: () => ({})
    },
    finalApproval: {
      type: repairFinalApprovalSchema,
      default: () => ({})
    },
    serviceType: {
      type: String,
      enum: ["repair"],
      default: "repair"
    },
    status: {
      type: String,
      enum: [
        "pending",
        "reviewing",
        "quoted",
        "approved",
        "rejected",
        "scheduled",
        "in_progress",
        "waiting_parts",
        "ready_for_pickup",
        "for_approval",
        "completed",
        "cancelled"
      ],
      default: "pending",
      index: true
    },
    branchLabel: {
      type: String,
      default: "",
      trim: true
    },
    pickupMethod: {
      type: String,
      enum: ["drop_off", "pickup"],
      default: "drop_off"
    },
    contactNumber: {
      type: String,
      required: true,
      trim: true
    },
    // PH-normalized contact (09xx) used for dedupe/tracking so
    // +63917..., 63917..., 917... and 0917... are one customer.
    contactNormalized: {
      type: String,
      default: "",
      trim: true
    },
    alternateContact: {
      type: String,
      default: "",
      trim: true
    },
    device: {
      type: repairDeviceSchema,
      required: true
    },
    issueDescription: {
      type: String,
      required: true,
      trim: true
    },
    preferredScheduleAt: {
      type: Date,
      default: null
    },
    scheduledAt: {
      type: Date,
      default: null
    },
    scheduleNotes: {
      type: String,
      default: "",
      trim: true
    },
    // Phase 2 booking confirmation (admin-set only, via
    // PATCH /repairs/:id/booking-confirmation): whether the customer
    // confirmed the booking, no-showed, or cancelled, and the deposit
    // state. No deposit amount is ever assumed: depositAmount stays null
    // unless admin enters the exact amount agreed with the customer.
    bookingConfirmationStatus: {
      type: String,
      enum: ["unconfirmed", "confirmed", "no_show", "cancelled_by_customer"],
      default: "unconfirmed"
    },
    depositStatus: {
      type: String,
      enum: ["none", "requested", "received", "refunded"],
      default: "none"
    },
    depositAmount: {
      type: Number,
      default: null
    },
    confirmedAt: {
      type: Date,
      default: null
    },
    availableSlots: {
      type: [repairSlotSchema],
      default: []
    },
    reportedIssueAttachments: {
      type: [repairAttachmentSchema],
      default: []
    },
    beforeRepairAttachments: {
      type: [repairAttachmentSchema],
      default: []
    },
    diagnosisAttachments: {
      type: [repairAttachmentSchema],
      default: []
    },
    afterRepairAttachments: {
      type: [repairAttachmentSchema],
      default: []
    },
    proofOfCompletionAttachments: {
      type: [repairAttachmentSchema],
      default: []
    },
    quote: {
      type: repairQuoteSchema,
      default: () => ({})
    },
    partsUsed: {
      type: [repairPartSchema],
      default: []
    },
    slaHours: {
      type: Number,
      default: 72
    },
    dueAt: {
      type: Date,
      default: null
    },
    technicianNotes: {
      type: String,
      default: "",
      trim: true
    },
    // Phase 3 admin-controlled public tracking fields. publicNote/etaAt
    // are shown on guest tracking; messengerContact and costing are
    // admin-only and never serialized publicly.
    publicNote: {
      type: String,
      default: "",
      trim: true
    },
    etaAt: {
      type: Date,
      default: null
    },
    messengerContact: {
      type: String,
      default: "",
      trim: true
    },
    costing: {
      type: repairCostingSchema,
      default: () => ({})
    },
    photoConsent: {
      type: repairPhotoConsentSchema,
      default: () => ({})
    },
    finalSummary: {
      type: String,
      default: "",
      trim: true
    },
    warranty: {
      type: repairWarrantySchema,
      default: () => ({})
    },
    rating: {
      type: repairRatingSchema,
      default: () => ({})
    },
    dispute: {
      type: repairDisputeSchema,
      default: () => ({})
    },
    claimOtp: {
      type: String,
      default: "",
      trim: true
    },
    claimOtpExpiresAt: {
      type: Date,
      default: null
    },
    pickedUpAt: {
      type: Date,
      default: null
    },
    completedAt: {
      type: Date,
      default: null
    },
    cancelledAt: {
      type: Date,
      default: null
    },
    timeline: {
      type: [repairTimelineEntrySchema],
      default: []
    },
    auditTrail: {
      type: [repairAuditEntrySchema],
      default: []
    },
    // Locked step process history. Append-only in application code;
    // reopen/cancel/payment/quote decisions keep their reason here.
    processHistory: {
      type: [repairProcessHistoryEntrySchema],
      default: []
    },
    // Client-generated idempotency key for one booking form submit.
    // Replaying the same submit returns the same locked booking.
    submissionKey: {
      type: String,
      default: "",
      trim: true
    },
    // Owner-scoped idempotency key (customer:<id>:<key> or
    // guest:<contactNormalized>:<key>). Unique + sparse: concurrent
    // replays collide here and return the existing booking instead of
    // creating duplicates (booking audit gap 2). Real partial unique
    // index lives in backend/db/schema.sql.
    submissionDedupeKey: {
      type: String,
      default: "",
      trim: true,
      unique: true,
      sparse: true
    },
    // Hash of owner + device + issue for the no-key content dedupe
    // window (booking audit gap 4). Not unique: the same content may
    // legitimately be booked again after the window.
    contentDedupeKey: {
      type: String,
      default: "",
      trim: true
    },
    // First time Admin opened the pending booking detail. Progress
    // truth (gap 9): Open completes only once this is set.
    adminOpenedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

repairRequestSchema.index({ customer: 1, createdAt: -1 });
repairRequestSchema.index({ seller: 1, status: 1, createdAt: -1 });
repairRequestSchema.index({ status: 1, createdAt: -1 });

repairRequestSchema.pre("validate", async function ensureRequestNumber(next) {
  if (this.requestNumber) {
    next();
    return;
  }

  let candidate = "";
  let exists = true;

  while (exists) {
    candidate = generateRepairRequestNumber();
    exists = Boolean(await this.constructor.exists({ requestNumber: candidate }));
  }

  this.requestNumber = candidate;
  next();
});

export const RepairRequest = defineModel("RepairRequest", repairRequestSchema, { table: "repair_requests" });
