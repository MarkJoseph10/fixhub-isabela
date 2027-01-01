import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Ban,
  ArrowUpRight,
  Boxes,
  CalendarRange,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Copy,
  CreditCard,
  FileText,
  Filter,
  ImagePlus,
  LoaderCircle,
  MapPin,
  MessageSquare,
  MoreHorizontal,
  PackageSearch,
  Phone,
  Plus,
  Printer,
  RefreshCcw,
  Search,
  Settings2,
  ShieldAlert,
  Star,
  Upload,
  UserRound,
  Wrench,
  X
} from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { MediaButtons } from "../../components/common/MediaPicker";
import api from "../../api/client";
import LoadingScreen from "../../components/common/LoadingScreen";
// Admin-only costing/warranty/photo panel: lazy so customer repairs
// page does not download it.
const Phase3RepairPanel = lazy(() => import("../../components/repair/Phase3RepairPanel"));
const AssignTechnicianPanel = lazy(() => import("../../components/technician/AssignTechnicianPanel"));
import RepairProcessWizard from "../../components/repair/RepairProcessWizard";
import ConfirmSheet from "../../components/repair/ConfirmSheet";
import BookingWizard from "../../components/repair/BookingWizard";
import { FALLBACK_REPAIR_SERVICES } from "../../utils/repairServices";
import { useAuth } from "../../context/AuthContext";
import { useChat } from "../../context/ChatContext";
import { Capacitor } from "@capacitor/core";
import { captureImageFile, isNativeMediaAvailable, pickImageFile } from "../../utils/nativeMedia";
import {
  addRepairSlot,
  assignRepairRequest,
  bookRepairSlot,
  claimRepairRequest,
  createRepairRequest,
  fetchRepairOptions,
  fetchRepairRequest,
  fetchRepairRequests,
  finalizeRepairRequest,
  respondRepairQuote,
  submitRepairQuote,
  submitRepairRating,
  updateRepairDispute,
  updateRepairSchedule,
  updateRepairServicePoints,
  updateRepairSlot,
  updateRepairStatus,
  uploadRepairAttachments
} from "../../services/repairService";
import { peso } from "../../utils/commerce";
import { resolveMediaUrl } from "../../utils/media";
import { compressImageFiles } from "../../utils/imageCompress";
import RepairInlineChat from "../../components/chat/RepairInlineChat";
import {
  REPAIR_ARCHIVE_GROUPS,
  REPAIR_ATTACHMENT_GROUPS,
  REPAIR_STATUS_OPTIONS,
  countRepairsByArchiveGroup,
  getRepairArchiveGroup,
  getRepairReopenStatus,
  isArchivedRepairStatus,
  formatRepairDateTime,
  getRepairPaymentLabel,
  getRepairScheduleLabel,
  getRepairStatusLabel,
  getRepairStatusTone,
  getRepairTitle,
  getRepairWaitingBadge
} from "../../utils/repairs";

const paymentStatusOptions = [
  { value: "unpaid", label: "Unpaid" },
  { value: "pending", label: "Pending" },
  { value: "paid", label: "Paid" },
  { value: "waived", label: "Waived" }
];
const paymentMethodOptions = [
  { value: "", label: "No payment method yet" },
  { value: "cash", label: "Cash" },
  { value: "gcash", label: "GCash" },
  { value: "maya", label: "Maya" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "paypal", label: "PayPal" },
  { value: "stripe", label: "Stripe" }
];
const pickupMethodOptions = [
  { value: "drop_off", label: "Drop-off" },
  { value: "pickup", label: "Pickup request" }
];
const customerStatMeta = [
  { key: "total", label: "Total bookings", icon: Wrench, filter: "all" },
  { key: "open", label: "Open", icon: Clock3, filter: "open" },
  { key: "waitingCustomer", label: "Waiting on you", icon: AlertTriangle, filter: "waitingCustomer" },
  { key: "completed", label: "Completed", icon: CheckCircle2, filter: "completed" }
];
const sellerStatMeta = [
  { key: "total", label: "Assigned jobs", icon: Wrench, filter: "all" },
  { key: "pending", label: "Pending triage", icon: Clock3, filter: "pending" },
  { key: "waitingApproval", label: "Waiting approval", icon: CreditCard, filter: "waitingApproval" },
  { key: "waitingParts", label: "Waiting parts", icon: Boxes, filter: "waitingParts" },
  { key: "pickup", label: "Ready for pickup", icon: ClipboardList, filter: "pickup" },
  { key: "overdue", label: "Overdue", icon: AlertTriangle, filter: "overdue" }
];
const adminStatMeta = [
  { key: "total", label: "All jobs", icon: Wrench, filter: "all" },
  { key: "unassigned", label: "Unassigned", icon: UserRound, filter: "unassigned" },
  { key: "overdue", label: "Overdue", icon: AlertTriangle, filter: "overdue" },
  { key: "waitingApproval", label: "Waiting approval", icon: CreditCard, filter: "waitingApproval" },
  { key: "disputed", label: "Disputed", icon: ShieldAlert, filter: "disputed" },
  { key: "pickup", label: "Ready for pickup", icon: ClipboardList, filter: "pickup" }
];
const initialSlotForm = { label: "", startAt: "", endAt: "", note: "", status: "available" };
const initialScheduleForm = { scheduledAt: "", scheduleNotes: "" };
const initialQuoteForm = {
  laborFee: "",
  partsFee: "",
  otherFee: "",
  estimatedCompletionAt: "",
  notes: "",
  paymentStatus: "unpaid",
  paymentMethod: "",
  paymentReference: "",
  technicianNotes: ""
};
const initialFinalizeForm = {
  technicianNotes: "",
  finalSummary: "",
  paymentStatus: "unpaid",
  paymentMethod: "",
  paymentReference: "",
  warrantyDurationDays: "",
  warrantyNote: "",
  dueAt: "",
  status: "keep",
  partsUsed: [{ name: "", quantity: 1, cost: "", note: "", linkedProductId: "", linkedProductCategory: "", stock: 0 }]
};

function classNames(...values) {
  return values.filter(Boolean).join(" ");
}

function extractErrorMessage(error, fallback) {
  return error?.response?.data?.message || fallback;
}

function toDateTimeInputValue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return adjusted.toISOString().slice(0, 16);
}

function safeNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function humanizePickupMethod(value = "") {
  return pickupMethodOptions.find((option) => option.value === value)?.label || "Drop-off";
}

function escapeHtml(value = "") {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#039;");
}

function sortRepairs(items = []) {
  return [...items].sort((left, right) => {
    return new Date(right.updatedAt || right.createdAt || 0).getTime() - new Date(left.updatedAt || left.createdAt || 0).getTime();
  });
}

function upsertRepair(items, repairRequest) {
  if (!repairRequest?._id) return sortRepairs(items);
  const nextItems = [...(items || []).filter((item) => item._id !== repairRequest._id), repairRequest];
  return sortRepairs(nextItems);
}

function matchesRepairSearch(repairRequest, value = "") {
  const needle = String(value || "").trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    repairRequest.requestNumber,
    repairRequest.device?.type,
    repairRequest.device?.brand,
    repairRequest.device?.model,
    repairRequest.issueDescription,
    repairRequest.branchLabel,
    repairRequest.contactNumber,
    repairRequest.customer?.name,
    repairRequest.customer?.email,
    repairRequest.seller?.storeName,
    repairRequest.seller?.name
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

function buildBookingStats(items = [], isCustomerMode) {
  if (isCustomerMode) {
    return {
      total: items.length,
      open: items.filter((item) => !["completed", "cancelled"].includes(item.status)).length,
      waitingCustomer: items.filter((item) => ["quoted", "ready_for_pickup"].includes(item.status)).length,
      completed: items.filter((item) => item.status === "completed").length,
      pending: 0,
      waitingApproval: 0,
      waitingParts: 0,
      pickup: 0,
      overdue: 0,
      unassigned: 0,
      disputed: 0
    };
  }
  return {
    total: items.length,
    pending: items.filter((item) => ["pending", "reviewing"].includes(item.status)).length,
    open: items.filter((item) => !["completed", "cancelled"].includes(item.status)).length,
    waitingCustomer: 0,
    completed: items.filter((item) => item.status === "completed").length,
    waitingApproval: items.filter((item) => item.queueFlags?.isWaitingCustomerApproval).length,
    waitingParts: items.filter((item) => item.queueFlags?.isWaitingParts).length,
    pickup: items.filter((item) => item.queueFlags?.isReadyForPickup).length,
    overdue: items.filter((item) => item.queueFlags?.isOverdue).length,
    unassigned: items.filter((item) => item.queueFlags?.isUnassigned).length,
    disputed: items.filter((item) => item.queueFlags?.isDisputed).length
  };
}

function buildDefaultQuoteForm(repairRequest) {
  return {
    laborFee: repairRequest?.quote?.laborFee ?? "",
    partsFee: repairRequest?.quote?.partsFee ?? "",
    otherFee: repairRequest?.quote?.otherFee ?? "",
    estimatedCompletionAt: toDateTimeInputValue(repairRequest?.quote?.estimatedCompletionAt),
    notes: repairRequest?.quote?.notes || "",
    paymentStatus: repairRequest?.quote?.paymentStatus || "unpaid",
    paymentMethod: repairRequest?.quote?.paymentMethod || "",
    paymentReference: repairRequest?.quote?.paymentReference || "",
    technicianNotes: repairRequest?.technicianNotes || ""
  };
}

function buildDefaultScheduleForm(repairRequest) {
  const candidate = repairRequest?.scheduledAt || repairRequest?.preferredScheduleAt;
  const isPast = candidate && new Date(candidate).getTime() <= Date.now();
  return {
    scheduledAt: isPast ? "" : toDateTimeInputValue(candidate),
    scheduleNotes: repairRequest?.scheduleNotes || ""
  };
}

function buildDefaultFinalizeForm(repairRequest) {
  const existingParts = Array.isArray(repairRequest?.partsUsed) && repairRequest.partsUsed.length
    ? repairRequest.partsUsed
    : initialFinalizeForm.partsUsed;
  return {
    technicianNotes: repairRequest?.technicianNotes || "",
    finalSummary: repairRequest?.finalSummary || "",
    paymentStatus: repairRequest?.quote?.paymentStatus || "unpaid",
    paymentMethod: repairRequest?.quote?.paymentMethod || "",
    paymentReference: repairRequest?.quote?.paymentReference || "",
    warrantyDurationDays: repairRequest?.warranty?.durationDays ?? "",
    warrantyNote: repairRequest?.warranty?.note || "",
    dueAt: toDateTimeInputValue(repairRequest?.dueAt),
    status: "keep",
    partsUsed: existingParts.map((part) => ({
      name: part.name || "",
      quantity: Number(part.quantity || 1),
      cost: part.cost ?? "",
      note: part.note || "",
      linkedProductId: part.linkedProduct?._id || "",
      linkedProductCategory: part.linkedProduct?.category || "",
      stock: Number(part.linkedProduct?.stock || 0)
    }))
  };
}

function buildSlotDrafts(repairRequest) {
  return Object.fromEntries(
    (repairRequest?.availableSlots || []).map((slot) => [
      slot._id,
      {
        label: slot.label || "",
        startAt: toDateTimeInputValue(slot.startAt),
        endAt: toDateTimeInputValue(slot.endAt),
        note: slot.note || ""
      }
    ])
  );
}

function parseServicePoints(value = "") {
  return [...new Set(
    String(value || "")
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean)
  )];
}

function buildServicePointDraft(points = []) {
  return (Array.isArray(points) ? points : []).filter(Boolean).join("\n");
}

function buildSlotStatusSummary(slots = []) {
  return {
    available: slots.filter((slot) => slot.status === "available").length,
    booked: slots.filter((slot) => slot.status === "booked").length,
    unavailable: slots.filter((slot) => slot.status === "unavailable").length,
    cancelled: slots.filter((slot) => slot.status === "cancelled").length
  };
}

function matchesQueueView(repairRequest, queueView = "all") {
  if (!repairRequest) return false;

  switch (queueView) {
    case "open":
      return !["completed", "cancelled"].includes(repairRequest.status);
    case "completed":
      return repairRequest.status === "completed";
    case "waitingCustomer":
      return ["quoted", "ready_for_pickup"].includes(repairRequest.status);
    case "pending":
      return ["pending", "reviewing"].includes(repairRequest.status);
    case "waitingApproval":
      return Boolean(repairRequest.queueFlags?.isWaitingCustomerApproval);
    case "waitingParts":
      return Boolean(repairRequest.queueFlags?.isWaitingParts);
    case "pickup":
      return Boolean(repairRequest.queueFlags?.isReadyForPickup);
    case "overdue":
      return Boolean(repairRequest.queueFlags?.isOverdue);
    case "unassigned":
      return Boolean(repairRequest.queueFlags?.isUnassigned);
    case "disputed":
      return Boolean(repairRequest.queueFlags?.isDisputed);
    default:
      return true;
  }
}

function printRepairReceipt(repairRequest) {
  if (typeof window === "undefined" || !repairRequest) return;
  const popup = window.open("", "_blank", "width=900,height=760");
  if (!popup) return;
  const title = escapeHtml(getRepairTitle(repairRequest));
  const summary = escapeHtml(repairRequest.finalSummary || repairRequest.issueDescription || "Repair service summary pending.");
  const partsRows = (repairRequest.partsUsed || [])
    .map(
      (part) => `
        <tr>
          <td>${escapeHtml(part.name || "Part")}</td>
          <td>${escapeHtml(String(part.quantity || 0))}</td>
          <td>${escapeHtml(peso(part.cost || 0))}</td>
          <td>${escapeHtml(peso(Number(part.quantity || 0) * Number(part.cost || 0)))}</td>
        </tr>
      `
    )
    .join("");
  const timelineRows = (repairRequest.timeline || [])
    .slice(-6)
    .map(
      (entry) => `
        <tr>
          <td>${escapeHtml(entry.label || "")}</td>
          <td>${escapeHtml(formatRepairDateTime(entry.createdAt))}</td>
          <td>${escapeHtml(entry.actor?.name || entry.actorName || "System")}</td>
        </tr>
      `
    )
    .join("");
  popup.document.write(`
    <html>
      <head>
        <title>${escapeHtml(repairRequest.requestNumber)}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 32px; color: #111827; }
          h1, h2, h3 { margin-bottom: 8px; }
          .muted { color: #6b7280; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 20px 0; }
          .card { border: 1px solid #e5e7eb; border-radius: 16px; padding: 16px; }
          .hero { border: 1px solid #dbeafe; border-radius: 20px; padding: 20px; background: #eff6ff; margin: 20px 0; }
          .certificate { border: 1px dashed #94a3b8; border-radius: 18px; padding: 18px; margin-top: 18px; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; }
          th, td { border-bottom: 1px solid #e5e7eb; padding: 10px; text-align: left; font-size: 14px; }
        </style>
      </head>
      <body>
        <h1>${title}</h1>
        <p class="muted">${escapeHtml(repairRequest.requestNumber)} | ${escapeHtml(getRepairStatusLabel(repairRequest.status))}</p>
        <div class="grid">
          <div class="card">
            <h3>Customer</h3>
            <p>${escapeHtml(repairRequest.customerName || repairRequest.customer?.name || repairRequest.customer?.email || "Customer")}</p>
            <p class="muted">${escapeHtml(repairRequest.contactNumber || "No contact number")}</p>
          </div>
          <div class="card">
            <h3>Repair desk</h3>
            <p>${escapeHtml("FixHub Isabela, Aurora, Isabela")}</p>
            <p class="muted">${escapeHtml(repairRequest.branchLabel || humanizePickupMethod(repairRequest.pickupMethod))}</p>
          </div>
        </div>
        <div class="card">
          <h3>Device</h3>
          <p>${escapeHtml(repairRequest.device?.brand || "")} ${escapeHtml(repairRequest.device?.model || repairRequest.device?.type || "")}</p>
          <p class="muted">${escapeHtml(repairRequest.issueDescription || "")}</p>
        </div>
        <div class="grid">
          <div class="card">
            <h3>Invoice</h3>
            <p>Approved amount: ${escapeHtml(getRepairPaymentLabel(repairRequest))}</p>
            <p>Payment status: ${escapeHtml(repairRequest.quote?.paymentStatus || "unpaid")}</p>
            <p>Payment method: ${escapeHtml(repairRequest.invoice?.paymentMethod || repairRequest.quote?.paymentMethod || "Not set")}</p>
            <p>Payment reference: ${escapeHtml(repairRequest.invoice?.paymentReference || repairRequest.quote?.paymentReference || "Not set")}</p>
          </div>
          <div class="card">
            <h3>Final findings</h3>
            <p>${summary}</p>
          </div>
        </div>
        <div class="hero">
          <h2>Warranty and completion summary</h2>
          <p>Warranty note: ${escapeHtml(repairRequest.warranty?.note || "No warranty note")}</p>
          <p>Warranty expiry: ${escapeHtml(repairRequest.warranty?.expiresAt ? formatRepairDateTime(repairRequest.warranty.expiresAt) : "Not set")}</p>
          <p>Repair desk: ${escapeHtml(repairRequest.branchLabel || humanizePickupMethod(repairRequest.pickupMethod))}</p>
        </div>
        <h2>Parts used</h2>
        <table>
          <thead><tr><th>Part</th><th>Qty</th><th>Unit cost</th><th>Total</th></tr></thead>
          <tbody>${partsRows || "<tr><td colspan='4'>No parts were logged.</td></tr>"}</tbody>
        </table>
        <h2>Recent timeline</h2>
        <table>
          <thead><tr><th>Update</th><th>When</th><th>By</th></tr></thead>
          <tbody>${timelineRows || "<tr><td colspan='3'>No updates yet.</td></tr>"}</tbody>
        </table>
        <div class="certificate">
          <h3>Repair completion certificate</h3>
          <p>This document confirms that ${title} under request ${escapeHtml(repairRequest.requestNumber)} was processed through the FixHub Isabela repair workflow.</p>
          <p>Status: ${escapeHtml(getRepairStatusLabel(repairRequest.status))}</p>
          <p>Customer: ${escapeHtml(repairRequest.customerName || repairRequest.customer?.name || repairRequest.customer?.email || "Customer")}</p>
        </div>
      </body>
    </html>
  `);
  popup.document.close();
  popup.focus();
  popup.print();
}

function Field({ label, helper, children }) {
  return (
    <label className="block space-y-2">
      <span className="text-xs uppercase tracking-[0.28em] text-slate-400">{label}</span>
      {children}
      {helper ? <span className="text-xs leading-6 text-slate-500">{helper}</span> : null}
    </label>
  );
}

function inputClassName(extra = "") {
  return classNames(
    "w-full rounded-2xl border border-white/10 bg-slate-950/40 px-4 py-3 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-brand-400/30 focus:bg-slate-950/60",
    extra
  );
}

function SectionCard({ eyebrow, title, description, actions, children, sectionId, className = "" }) {
  const isNativeApp = Capacitor.isNativePlatform();
  const cardClass = classNames(
    "glass-panel shadow-ambient",
    isNativeApp ? "rounded-[24px] p-4" : "rounded-[30px] p-5 sm:p-6",
    className
  );
  return (
    <section id={sectionId} className={cardClass}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          {eyebrow ? <p className="text-xs uppercase tracking-[0.28em] text-slate-400">{eyebrow}</p> : null}
          <h2 className={classNames("mt-2 font-semibold text-white", isNativeApp ? "text-lg" : "text-xl")}>{title}</h2>
          {description ? (
            <p className={classNames("mt-3 max-w-3xl text-slate-300", isNativeApp ? "text-[13px] leading-6" : "text-sm leading-7")}>
              {description}
            </p>
          ) : null}
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      <div className={classNames(isNativeApp ? "mt-4" : "mt-5")}>{children}</div>
    </section>
  );
}

const CUSTOMER_REPAIR_STEPS = [
  { key: "pending", label: "Booking sent" },
  { key: "reviewing", label: "Estimate on the way" },
  { key: "quoted", label: "Your approval" },
  { key: "approved", label: "Choose a schedule" },
  { key: "in_progress", label: "Repair in progress" },
  { key: "ready_for_pickup", label: "Ready to claim" },
  { key: "completed", label: "Completed" }
];

function getCustomerFriendlyStatusLabel(status = "") {
  switch (String(status || "").toLowerCase()) {
    case "pending":
      return "Booking received";
    case "reviewing":
      return "We are reviewing your device";
    case "quoted":
      return "Your approval is needed";
    case "approved":
      return "Ready for scheduling";
    case "scheduled":
      return "Schedule confirmed";
    case "in_progress":
      return "Repair in progress";
    case "waiting_parts":
      return "Waiting for parts";
    case "ready_for_pickup":
      return "Your device is ready to claim";
    case "completed":
      return "Repair completed";
    case "rejected":
      return "Estimate was not approved";
    case "cancelled":
      return "Repair request closed";
    default:
      return getRepairStatusLabel(status);
  }
}

function getCustomerFriendlyWaitingText(repairRequest) {
  const status = String(repairRequest?.status || "").toLowerCase();

  if (status === "pending") {
    return "Your booking was submitted and is waiting for review.";
  }
  if (status === "reviewing") {
    return "The repair desk is checking the problem and preparing your estimate.";
  }
  if (status === "quoted") {
    return "Please review the estimate so the repair can move forward.";
  }
  if (status === "approved") {
    return (repairRequest?.availableSlots || []).some((slot) => slot.status === "available")
      ? "Choose a repair time that works for you."
      : "The quote is approved. A repair time will be offered soon.";
  }
  if (status === "scheduled") {
    return "Your repair schedule is confirmed.";
  }
  if (status === "in_progress") {
    return "Your device is currently being repaired.";
  }
  if (status === "waiting_parts") {
    return "The repair is waiting for parts or a replacement item.";
  }
  if (status === "ready_for_pickup") {
    return "Use your claim code when you are ready to pick up your device.";
  }
  if (status === "completed") {
    return repairRequest?.rating?.createdAt ? "This repair is complete." : "Your repair is complete. You can now rate the service.";
  }
  if (status === "rejected") {
    return "The estimate was not approved yet. Message the repair desk if you want it revised.";
  }
  if (status === "cancelled") {
    return "This repair request is already closed.";
  }

  return getRepairWaitingBadge(repairRequest);
}

function getCustomerStepIndex(repairRequest) {
  const status = String(repairRequest?.status || "").toLowerCase();

  switch (status) {
    case "pending":
      return 0;
    case "reviewing":
      return 1;
    case "quoted":
    case "rejected":
      return 2;
    case "approved":
      return 3;
    case "scheduled":
    case "in_progress":
    case "waiting_parts":
      return 4;
    case "ready_for_pickup":
      return 5;
    case "completed":
      return 6;
    default:
      return 0;
  }
}

function getCustomerLatestUpdate(repairRequest) {
  const items = Array.isArray(repairRequest?.timeline) ? repairRequest.timeline : [];
  if (!items.length) return null;
  return [...items].sort((left, right) => new Date(right.createdAt || 0).getTime() - new Date(left.createdAt || 0).getTime())[0];
}

function getCustomerPrimaryAction(repairRequest) {
  if (!repairRequest) return null;

  const status = String(repairRequest.status || "").toLowerCase();
  const availableSlotCount = (repairRequest.availableSlots || []).filter((slot) => slot.status === "available").length;

  if (status === "quoted" && repairRequest.permissions?.canApproveQuote) {
    return {
      key: "approve_quote",
      label: "Review estimate",
      description: "Approve or reject the estimate so the repair can continue."
    };
  }

  if (status === "approved" && availableSlotCount > 0) {
    return {
      key: "book_slot",
      label: "Choose your schedule",
      description: "Pick the repair time that works best for you."
    };
  }

  if (status === "ready_for_pickup" && repairRequest.claim?.otp && repairRequest.status !== "completed") {
    return {
      key: "claim_with_otp",
      label: "Claim your device",
      description: "Use the claim code to verify pickup when you arrive."
    };
  }

  if (repairRequest.permissions?.canRate) {
    return {
      key: "rate_service",
      label: "Rate the repair service",
      description: "Share how the repair went after completion."
    };
  }

  if (["pending", "reviewing", "scheduled", "in_progress", "waiting_parts", "rejected"].includes(status)) {
    return {
      key: "open_chat",
      label: status === "rejected" ? "Request new estimate" : "Message FixHub",
      description: status === "rejected"
        ? "Use chat if you want the estimate updated before moving forward."
        : "Send a message if you need clarification or a status update."
    };
  }

  return null;
}

function getCustomerActionCopy(action = {}) {
  const byKey = {
    approve_quote: {
      label: "Review estimate",
      description: "Check the estimate and approve or reject it so your repair can move forward."
    },
    book_slot: {
      label: "Choose your schedule",
      description: "Pick the repair time that works best for you."
    },
    upload_proof: {
      label: "Add photos or videos",
      description: "Upload clearer damage photos or follow-up proof for the repair desk."
    },
    open_chat: {
      label: "Message FixHub",
      description: "Ask questions about the estimate, schedule, progress, or release."
    },
    claim_with_otp: {
      label: "Claim your device",
      description: "Use your claim code to verify pickup when your device is ready."
    },
    rate_service: {
      label: "Rate the repair service",
      description: "Share feedback about the repair quality, turnaround time, and communication."
    }
  };

  return {
    label: byKey[action.key]?.label || action.label,
    description: byKey[action.key]?.description || action.description || ""
  };
}

function CustomerOverviewCard({ label, title, description, tone = "default" }) {
  const isNativeApp = Capacitor.isNativePlatform();
  return (
    <div
      className={classNames(
        "border",
        isNativeApp ? "rounded-[20px] p-3" : "rounded-[24px] p-4",
        tone === "brand"
          ? "border-brand-400/20 bg-brand-500/10"
          : tone === "emerald"
            ? "border-emerald-400/20 bg-emerald-500/10"
            : tone === "amber"
              ? "border-amber-400/20 bg-amber-500/10"
              : "border-white/10 bg-white/5"
      )}
    >
      <p className="text-xs uppercase tracking-[0.24em] text-slate-400">{label}</p>
      <p className={classNames("mt-3 font-semibold text-white", isNativeApp ? "text-sm" : "text-base")}>{title}</p>
      {description ? <p className={classNames("mt-2 text-slate-300", isNativeApp ? "text-xs leading-5" : "text-sm leading-6")}>{description}</p> : null}
    </div>
  );
}

function CustomerProgressStepper({ repairRequest }) {
  const isNativeApp = Capacitor.isNativePlatform();
  const currentIndex = getCustomerStepIndex(repairRequest);
  const status = String(repairRequest?.status || "").toLowerCase();

  return (
    <div className={classNames("border border-white/10 bg-slate-950/30", isNativeApp ? "rounded-[22px] p-3" : "rounded-[26px] p-4")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-slate-500">Progress tracker</p>
          <p className={classNames("mt-2 text-slate-300", isNativeApp ? "text-xs" : "text-sm")}>Follow your repair from booking to pickup in one simple view.</p>
        </div>
        <StatusBadge status={repairRequest?.status} label={getCustomerFriendlyStatusLabel(repairRequest?.status)} />
      </div>
      <div className={classNames("mt-4 grid", isNativeApp ? "grid-cols-2 gap-2" : "gap-3 md:grid-cols-2 xl:grid-cols-7")}>
        {CUSTOMER_REPAIR_STEPS.map((step, index) => {
          const done = status === "completed" ? index <= currentIndex : index < currentIndex;
          const current = index === currentIndex && !["cancelled"].includes(status);

          return (
            <div
                key={step.key}
                className={classNames(
                  "border",
                  isNativeApp ? "rounded-[18px] p-2.5" : "rounded-[22px] p-3",
                  current
                    ? "border-brand-400/30 bg-brand-500/10"
                    : done
                    ? "border-emerald-400/20 bg-emerald-500/10"
                    : "border-white/10 bg-white/5"
              )}
            >
              <div className="flex items-center gap-3">
                <span
                  className={classNames(
                    "inline-flex items-center justify-center rounded-full border text-xs font-semibold",
                    isNativeApp ? "h-7 w-7" : "h-8 w-8",
                    current
                      ? "border-brand-400/30 bg-brand-500/20 text-white"
                      : done
                        ? "border-emerald-400/20 bg-emerald-500/20 text-emerald-100"
                        : "border-white/10 bg-slate-950/30 text-slate-400"
                  )}
                >
                  {index + 1}
                </span>
                <div>
                  <p className={classNames("font-semibold text-white", isNativeApp ? "text-xs" : "text-sm")}>{step.label}</p>
                  <p className={classNames("mt-1 uppercase tracking-[0.18em] text-slate-500", isNativeApp ? "text-[10px]" : "text-[11px]")}>
                    {current ? "Current" : done ? "Done" : "Coming up"}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {status === "waiting_parts" ? (
        <div className="mt-4 rounded-[20px] border border-amber-400/20 bg-amber-500/10 p-4 text-sm leading-6 text-amber-100">
          The repair desk is currently waiting for parts or a replacement item before the work can continue.
        </div>
      ) : null}
      {status === "rejected" ? (
        <div className="mt-4 rounded-[20px] border border-rose-400/20 bg-rose-500/10 p-4 text-sm leading-6 text-rose-100">
          The estimate was not approved yet. You can message the repair desk if you want it revised.
        </div>
      ) : null}
      {status === "cancelled" ? (
        <div className="mt-4 rounded-[20px] border border-rose-400/20 bg-rose-500/10 p-4 text-sm leading-6 text-rose-100">
          This repair request has been closed.
        </div>
      ) : null}
    </div>
  );
}

function CollapsiblePanel({ title, description, children, defaultOpen = false }) {
  const isNativeApp = Capacitor.isNativePlatform();
  return (
    <details open={defaultOpen} className={classNames("border border-white/10 bg-white/5", isNativeApp ? "rounded-[20px] p-3" : "rounded-[24px] p-4")}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
        <div>
          <p className={classNames("font-semibold text-white", isNativeApp ? "text-xs" : "text-sm")}>{title}</p>
          {description ? <p className={classNames("mt-2 text-slate-400", isNativeApp ? "text-xs leading-5" : "text-sm leading-6")}>{description}</p> : null}
        </div>
        <span className={classNames("rounded-full border border-white/10 bg-slate-950/30 font-semibold text-slate-200", isNativeApp ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-xs")}>
          See more
        </span>
      </summary>
      <div className={classNames(isNativeApp ? "mt-3" : "mt-4")}>{children}</div>
    </details>
  );
}

function MaybeCollapse({ collapse, title, description, children }) {
  if (!collapse) return <>{children}</>;
  return (
    <CollapsiblePanel title={title} description={description}>
      {children}
    </CollapsiblePanel>
  );
}

function StatusBadge({ status, label }) {
  return (
    <span className={classNames("inline-flex rounded-full border px-3 py-1.5 text-xs font-semibold", getRepairStatusTone(status))}>
      {label || getRepairStatusLabel(status)}
    </span>
  );
}

function QueueCard({ repairRequest, isActive, onClick, isCustomerMode = false, onAccept, onMessage, onReopen, accepting = false }) {
  const isNativeApp = Capacitor.isNativePlatform();
  const flags = [
    repairRequest.queueFlags?.isUnassigned ? "Unassigned" : "",
    repairRequest.queueFlags?.isOverdue ? "Overdue" : "",
    repairRequest.queueFlags?.isWaitingCustomerApproval ? "Waiting approval" : "",
    repairRequest.queueFlags?.isWaitingParts ? "Waiting parts" : "",
    repairRequest.queueFlags?.isReadyForPickup ? "Ready for pickup" : "",
    repairRequest.queueFlags?.isDisputed ? "Disputed" : ""
  ].filter(Boolean);

  const isNewBooking = !isCustomerMode && repairRequest.status === "pending";
  const isArchived = isArchivedRepairStatus(repairRequest.status);
  return (
    <div
      className={classNames(
        "fx-cv-sm w-full border text-left",
        isNativeApp ? "rounded-[20px] p-3" : "rounded-[26px] p-4",
        isNewBooking ? "border-emerald-300/35 bg-emerald-400/10" : isActive ? "border-brand-400/40 bg-brand-500/15" : "border-white/10 bg-white/5"
      )}
      >
      <button type="button" onClick={onClick} className="block w-full text-left" aria-label={`View ${getRepairTitle(repairRequest)}`}>

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-semibold text-white">{getRepairTitle(repairRequest)}</p>
              <StatusBadge status={repairRequest.status} label={isCustomerMode ? getCustomerFriendlyStatusLabel(repairRequest.status) : undefined} />
            </div>
            <p className="mt-1 text-xs uppercase tracking-[0.2em] text-slate-400">{repairRequest.requestNumber}</p>
          </div>
          <p className={classNames("text-slate-500", isNativeApp ? "text-[10px]" : "text-[11px]")}>{formatRepairDateTime(repairRequest.updatedAt)}</p>
        </div>
        {repairRequest.attachments?.reportedIssue?.find((a) => a.type === "image") ? (
          <img src={resolveMediaUrl(repairRequest.attachments.reportedIssue.find((a) => a.type === "image").url)} alt="" loading="lazy" className="mt-3 h-24 w-full rounded-2xl object-cover" />
        ) : null}
        <div className={classNames("mt-4 grid", isNativeApp ? "gap-2" : "gap-3 sm:grid-cols-2")}>
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Issue</p>
            <p className={classNames("mt-1 line-clamp-2 text-slate-300", isNativeApp ? "text-xs leading-5" : "text-sm leading-6")}>{repairRequest.issueDescription || "No issue description yet."}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Schedule</p>
            <p className={classNames("mt-1 text-slate-300", isNativeApp ? "text-xs leading-5" : "text-sm leading-6")}>{getRepairScheduleLabel(repairRequest)}</p>
            <p className={classNames("mt-1 text-slate-500", isNativeApp ? "text-[11px]" : "text-xs")}>{isCustomerMode ? getCustomerFriendlyWaitingText(repairRequest) : getRepairWaitingBadge(repairRequest)}</p>
          </div>
        </div>
        <div className={classNames("mt-4 flex flex-wrap items-center gap-2 text-slate-400", isNativeApp ? "text-[11px]" : "text-xs")}>
          {isCustomerMode ? (
            <>
              <span>{"FixHub Isabela, Aurora"}</span>
              <span className="text-slate-600">|</span>
              <span>{repairRequest.branchLabel || humanizePickupMethod(repairRequest.pickupMethod)}</span>
            </>
          ) : (
            <>
              <span>{repairRequest.customerName || repairRequest.customerName || repairRequest.customer?.name || repairRequest.customer?.email || "Customer"}</span>
              <span className="text-slate-600">|</span>
              <span>{repairRequest.contactNumber || repairRequest.branchLabel || "Aurora, Isabela"}</span>
            </>
          )}
          {flags.length ? (
            <>
              <span className="text-slate-600">|</span>
            {flags.map((flag) => (
              <span key={flag} className="rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[10px] uppercase tracking-[0.18em] text-slate-300">
                {flag}
              </span>
            ))}
          </>
        ) : null}
      </div>
      </button>
      <div className="mt-3">
        <button
          type="button"
          onClick={onClick}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-full bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600"
        >
          Open
        </button>
      </div>
    </div>
  );
}

function AttachmentGallery({ title, attachments = [] }) {
  const isNativeApp = Capacitor.isNativePlatform();
  return (
    <div className={classNames("border border-white/10 bg-white/5", isNativeApp ? "rounded-[20px] p-3" : "rounded-[24px] p-4")}>
      <div className="flex items-center justify-between gap-3">
        <p className={classNames("font-semibold text-white", isNativeApp ? "text-xs" : "text-sm")}>{title}</p>
        <span className={classNames("uppercase tracking-[0.2em] text-slate-500", isNativeApp ? "text-[10px]" : "text-xs")}>{attachments.length} file{attachments.length === 1 ? "" : "s"}</span>
      </div>
      {attachments.length ? (
        <div className={classNames("mt-4 grid", isNativeApp ? "gap-2" : "gap-3 sm:grid-cols-2")}>
          {attachments.map((attachment) => (
            <div key={attachment._id} className={classNames("overflow-hidden border border-white/10 bg-slate-950/30", isNativeApp ? "rounded-[18px]" : "rounded-[22px]")}>
              {attachment.type === "video" ? (
                <video controls preload="metadata" className={classNames("w-full bg-slate-950 object-cover", isNativeApp ? "h-32" : "h-48")} src={resolveMediaUrl(attachment.url)} />
              ) : (
                <img src={resolveMediaUrl(attachment.url)} alt={attachment.originalName || title} className={classNames("w-full object-cover", isNativeApp ? "h-32" : "h-48")} loading="lazy" />
              )}
              <div className={classNames("space-y-1", isNativeApp ? "p-2.5" : "p-3")}>
                <p className={classNames("truncate font-medium text-white", isNativeApp ? "text-xs" : "text-sm")}>{attachment.originalName || "Attachment"}</p>
                <a href={resolveMediaUrl(attachment.url)} target="_blank" rel="noreferrer" className={classNames("inline-flex items-center gap-1 text-cyan-200 transition hover:text-white", isNativeApp ? "text-[11px]" : "text-xs")}>
                  Open file
                  <ArrowUpRight size={12} />
                </a>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-4 rounded-[20px] border border-dashed border-white/10 px-4 py-8 text-center text-sm text-slate-400">
          No uploads in this section yet.
        </div>
      )}
    </div>
  );
}

function PendingFiles({ files, onRemove }) {
  if (!files.length) return null;
  return (
    <div className="mb-3 flex flex-wrap gap-2">
      {files.map((file, index) => (
        <span key={`${file.name}-${index}`} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200">
          {file.name}
          <button type="button" onClick={() => onRemove(index)} className="text-slate-400 transition hover:text-white">
            <X size={12} />
          </button>
        </span>
      ))}
    </div>
  );
}

function AttachmentUploadCard({ title, category, disabled, busy, onUpload, helper }) {
  const [files, setFiles] = useState([]);
  const nativeMediaEnabled = Capacitor.isNativePlatform() && isNativeMediaAvailable();

  useEffect(() => {
    setFiles([]);
  }, [category]);

  function appendFiles(incomingFiles = []) {
    if (!incomingFiles.length) return;
    setFiles((current) => [...current, ...incomingFiles].slice(0, 4));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!files.length) return;
    const success = await onUpload(files);
    if (success) setFiles([]);
  }

  async function handleCaptureImage() {
    const file = await captureImageFile(`repair-${category}-camera`);
    appendFiles(file ? [file] : []);
  }

  async function handlePickImage() {
    const file = await pickImageFile(`repair-${category}-gallery`);
    appendFiles(file ? [file] : []);
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-[24px] border border-white/10 bg-white/5 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-white">{title}</p>
          <p className="mt-2 text-sm leading-6 text-slate-400">{helper}</p>
        </div>
        <Upload size={16} className="text-slate-400" />
        </div>
        <div className="mt-4">
          <PendingFiles files={files} onRemove={(index) => setFiles((current) => current.filter((_, currentIndex) => currentIndex !== index))} />
          {nativeMediaEnabled ? (
            <div className="mb-3 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleCaptureImage().catch(() => {})}
                disabled={disabled || busy}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Camera size={15} />
                Take photo
              </button>
              <button
                type="button"
                onClick={() => handlePickImage().catch(() => {})}
                disabled={disabled || busy}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <ImagePlus size={15} />
                Choose from gallery
              </button>
            </div>
          ) : null}
          <MediaButtons
            disabled={disabled || busy}
            showTakePhoto={!nativeMediaEnabled}
            onFiles={appendFiles}
          />
      </div>
      <div className="mt-4 flex justify-end">
        <button type="submit" disabled={disabled || busy || !files.length} className="inline-flex items-center gap-2 rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60">
          {busy ? <LoaderCircle size={15} className="animate-spin" /> : <Upload size={15} />}
          {busy ? "Uploading..." : "Send pictures"}
        </button>
      </div>
    </form>
  );
}

function DetailMeta({ label, value, icon: Icon }) {
  const isNativeApp = Capacitor.isNativePlatform();
  return (
    <div className={classNames("border border-white/10 bg-white/5", isNativeApp ? "rounded-[18px] p-3" : "rounded-[22px] p-4")}>
      <div className="flex items-center gap-3">
        <div className={classNames("inline-flex items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-slate-300", isNativeApp ? "h-8 w-8" : "h-10 w-10")}>
          <Icon size={isNativeApp ? 14 : 16} />
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{label}</p>
          <p className={classNames("mt-1 text-white", isNativeApp ? "text-xs leading-5" : "text-sm leading-6")}>{value}</p>
        </div>
      </div>
    </div>
  );
}

function PartEditor({ value, onChange, productOptions = [] }) {
  function updateRow(index, field, nextValue) {
    onChange(value.map((row, rowIndex) => (rowIndex === index ? { ...row, [field]: nextValue } : row)));
  }

  function updateLinkedProduct(index, productId) {
    const selectedProduct = productOptions.find((product) => String(product._id) === String(productId));
    onChange(
      value.map((row, rowIndex) => {
        if (rowIndex !== index) {
          return row;
        }

        if (!selectedProduct) {
          return { ...row, linkedProductId: "", linkedProductCategory: "", stock: 0 };
        }

        return {
          ...row,
          linkedProductId: productId,
          linkedProductCategory: selectedProduct.category || "",
          name: row.name || selectedProduct.name || "",
          cost: row.cost === "" || Number(row.cost) === 0 ? Number(selectedProduct.price || 0) : row.cost,
          stock: Number(selectedProduct.stock || 0)
        };
      })
    );
  }

  function addRow() {
    onChange([...value, { name: "", quantity: 1, cost: "", note: "", linkedProductId: "", linkedProductCategory: "", stock: 0 }]);
  }
  function removeRow(index) {
    onChange(value.filter((_, rowIndex) => rowIndex !== index));
  }

  const partsTotal = value.reduce((sum, row) => sum + safeNumber(row.quantity, 1) * safeNumber(row.cost, 0), 0);

  return (
    <div className="space-y-3">
      {value.map((row, index) => (
        <div key={`part-${index}`} className="rounded-[22px] border border-white/10 bg-white/5 p-4">
          {(() => {
            const replacementOptions = row.linkedProductId
              ? productOptions
                  .filter((product) => {
                    if (String(product._id) === String(row.linkedProductId)) return false;
                    if (Number(product.stock || 0) <= 0) return false;
                    if (row.linkedProductCategory && product.category !== row.linkedProductCategory) return false;
                    return true;
                  })
                  .slice(0, 3)
              : [];
            const hasEnoughLinkedStock = Number(row.stock || 0) >= safeNumber(row.quantity, 1);

            return (
              <>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Field label="Part name">
                <input value={row.name} onChange={(event) => updateRow(index, "name", event.target.value)} className={inputClassName()} placeholder="Battery, screen, charging flex" />
              </Field>
            </div>
            <Field label="Quantity (pcs)">
              <input type="number" min="1" value={row.quantity} onChange={(event) => updateRow(index, "quantity", event.target.value)} className={inputClassName()} />
            </Field>
            <Field label="Cost (₱)">
              <input type="number" min="0" step="0.01" value={row.cost} onChange={(event) => updateRow(index, "cost", event.target.value)} className={inputClassName()} />
            </Field>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span className="rounded-full border border-white/10 bg-slate-950/30 px-3 py-1.5 text-slate-200">
              Row total {peso(safeNumber(row.quantity, 1) * safeNumber(row.cost, 0))}
            </span>
            {row.linkedProductId ? (
              <span className={classNames(
                "rounded-full border px-3 py-1.5",
                hasEnoughLinkedStock ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-100" : "border-rose-400/20 bg-rose-500/10 text-rose-100"
              )}>
                Stock {Number(row.stock || 0)}
              </span>
            ) : null}
            {row.linkedProductCategory ? (
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-slate-200">
                {row.linkedProductCategory}
              </span>
            ) : null}
          </div>
          {row.linkedProductId && !hasEnoughLinkedStock ? (
            <div className="mt-3 rounded-[18px] border border-amber-400/20 bg-amber-500/10 p-3 text-xs leading-6 text-amber-100">
              Linked stock is low for this quantity. Consider a replacement from the same category before finalizing the repair.
              {replacementOptions.length ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {replacementOptions.map((product) => (
                    <button
                      key={product._id}
                      type="button"
                      onClick={() => updateLinkedProduct(index, product._id)}
                      className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-white/10"
                    >
                      Use {product.name}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          <details className="mt-3 rounded-2xl border border-white/10 bg-white/5 p-3">
            <summary className="cursor-pointer text-sm font-semibold text-white">More options</summary>
            <div className="mt-3">
              <Field label="Part note (optional)">
                <input value={row.note} onChange={(event) => updateRow(index, "note", event.target.value)} className={inputClassName()} placeholder="Supplier, replacement version, compatibility note" />
              </Field>
            </div>
          </details>
          <div className="mt-3 flex justify-end">
            <button type="button" onClick={() => removeRow(index)} className="rounded-full border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-100">
              Remove part
            </button>
          </div>
              </>
            );
          })()}
        </div>
      ))}
      <button type="button" onClick={addRow} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10">
        <Plus size={15} />
        Add part
      </button>
      <div className="rounded-[20px] border border-white/10 bg-slate-950/30 px-4 py-3 text-sm text-slate-200">
        Estimated parts total: <span className="font-semibold text-white">{peso(partsTotal)}</span>
      </div>
    </div>
  );
}

function HistoryList({ title, items = [], emptyLabel = "No history yet.", tone = "default" }) {
  const toneClassName = tone === "audit"
    ? "border-violet-400/20 bg-violet-500/10"
    : "border-white/10 bg-white/5";

  return (
    <div className={classNames("rounded-[24px] border p-4", toneClassName)}>
      <p className="text-sm font-semibold text-white">{title}</p>
      {items.length ? (
        <div className="mt-4 space-y-3">
          {items.map((item) => (
            <div key={item._id} className="rounded-[18px] border border-white/10 bg-slate-950/30 p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold text-white">{item.label || item.title}</p>
                <span className="text-[11px] uppercase tracking-[0.18em] text-slate-500">{formatRepairDateTime(item.createdAt)}</span>
              </div>
              {item.message ? <p className="mt-2 text-sm leading-6 text-slate-300">{item.message}</p> : null}
              <p className="mt-2 text-xs text-slate-500">
                By {item.actor?.name || item.actorName || "System"}{item.actorRole ? ` • ${item.actorRole}` : ""}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-4 rounded-[20px] border border-dashed border-white/10 px-4 py-8 text-center text-sm text-slate-400">
          {emptyLabel}
        </div>
      )}
    </div>
  );
}

export default function RepairWorkspacePage({ mode = "customer", adminView = "", detailTab = "overview", listView = "pending" }) {
  const routeParams = useParams();
  const { user } = useAuth();
  const { openRepairChat } = useChat();
  const navigate = useNavigate();
  const detailFetchedRef = useRef("");
  const initializedRepairIdRef = useRef("");
  // ChatWidget is not mounted anywhere; open the real Messages page
  // for this repair instead of toggling invisible widget state.
  async function handleOpenRepairChat(repair) {
    const result = await openRepairChat(repair);
    const conversationId = result?.conversation?._id;
    const base = mode === "admin" ? "/admin/messages" : "/messages";
    navigate(conversationId ? `${base}/${conversationId}` : base);
  }
  // Confirm sheet helper: main button -> sheet -> [Confirm] runs it.
  function askConfirm({ title, summary, confirmLabel = "Confirm", danger = false, run }) {
    setConfirmAction({ title, summary, confirmLabel, danger, run });
  }
  function handleAcceptBooking(repair) {
    askConfirm({
      title: "Accept booking?",
      summary: <p>Accept {getRepairTitle(repair)} ni {repair.customerName || repair.customer?.name || "customer"}? Next: Sino gagawa? (Assign). This stays in history and is not undone in place.</p>,
      confirmLabel: "Accept booking",
      run: async () => {
        setBusyKey(`accept-${repair._id}`);
        setError("");
        setMessage("");
        try {
          await api.patch(`/repairs/${repair._id}/booking-confirmation`, {
            bookingConfirmationStatus: "confirmed"
          });
          const { data } = await api.patch(`/repairs/${repair._id}/status`, {
            status: "reviewing",
            note: "Booking accepted. Unit will be checked first.",
            summary: "Admin accepted the booking after opening it. Assign is next.",
            confirmIrreversible: true
          });
          if (data.repairRequest) syncUpdatedRepair(data.repairRequest);
          setMessage(`Booking accepted: ${repair.requestNumber || getRepairTitle(repair)}. Sino gagawa? is the next step.`);
        } catch (requestError) {
          setError(extractErrorMessage(requestError, "Booking could not be accepted. Try again."));
        } finally {
          setBusyKey("");
        }
      }
    });
  }
  // Reopen an archived booking (admin only). The backend guard only
  // allows completed/cancelled -> reviewing/in_progress with a note,
  // so history stays trustworthy.
  async function handleReopenBooking() {
    if (!reopenTarget) return;
    const note = reopenNote.trim();
    if (!note) {
      setError("Add a short note why this booking is being reopened.");
      return;
    }
    const target = reopenTarget;
    setBusyKey(`reopen-${target._id}`);
    setError("");
    setMessage("");
    try {
      const { data } = await api.patch(`/repairs/${target._id}/status`, {
        status: getRepairReopenStatus(target.status),
        note,
        reason: note,
        summary: note,
        confirmIrreversible: true
      });
      if (data.repairRequest) syncUpdatedRepair(data.repairRequest);
      setReopenTarget(null);
      setReopenNote("");
      setMessage(
        `Reopened: ${target.requestNumber || getRepairTitle(target)}. It is back in Pending bookings.`
      );
      if (mode === "admin" && adminView === "detail") {
        navigate(`/admin/repairs/${target._id}/overview`);
      }
    } catch (requestError) {
      setError(extractErrorMessage(requestError, "Booking could not be reopened. Try again."));
    } finally {
      setBusyKey("");
    }
  }
  const isNativeApp = Capacitor.isNativePlatform();
  const [searchParams, setSearchParams] = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [options, setOptions] = useState({ sellers: [] });
  const [catalogProducts, setCatalogProducts] = useState([]);
  const [repairRequests, setRepairRequests] = useState([]);
  const [searchValue, setSearchValue] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("newest");
  const [reopenTarget, setReopenTarget] = useState(null);
  const [reopenNote, setReopenNote] = useState("");
  const [queueView, setQueueView] = useState("all");
  const [sellerFilter, setSellerFilter] = useState("all");
  const [bookingOpen, setBookingOpen] = useState(mode === "customer" && listView === "pending");
  // Confirm sheet (gap 10): main button opens it, [Confirm] sends
  // confirmIrreversible: true. No confirm checkboxes anywhere.
  const [confirmAction, setConfirmAction] = useState(null);
  // More view: null = current step page only; "menu" or a section key
  // = that secondary capability on its own view, never below the step.
  const [moreView, setMoreView] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [quoteFree, setQuoteFree] = useState(false);
  const [freeReason, setFreeReason] = useState("");
  const [diagnosisEditReason, setDiagnosisEditReason] = useState("");
  const [paymentReason, setPaymentReason] = useState("");
  const [bookingOpsReason, setBookingOpsReason] = useState("");
  const [depositAmountInput, setDepositAmountInput] = useState("");
  const [quoteForm, setQuoteForm] = useState(initialQuoteForm);
  const [quoteResponseNote, setQuoteResponseNote] = useState("");
  const [slotForm, setSlotForm] = useState(initialSlotForm);
  const [slotDrafts, setSlotDrafts] = useState({});
  const [editingSlotId, setEditingSlotId] = useState("");
  const [selectedSlotId, setSelectedSlotId] = useState("");
  const [slotBookingNote, setSlotBookingNote] = useState("");
  const [scheduleForm, setScheduleForm] = useState(initialScheduleForm);
  const [statusOverrideValue, setStatusOverrideValue] = useState("pending");
  const [statusNote, setStatusNote] = useState("");
  const [assignForm, setAssignForm] = useState({ sellerId: "", branchLabel: "" });
  const [servicePointSellerId, setServicePointSellerId] = useState("");
  const [servicePointDraft, setServicePointDraft] = useState("");
  const [workflowStatusValue, setWorkflowStatusValue] = useState("reviewing");
  const [workflowStatusNote, setWorkflowStatusNote] = useState("");
  const [finalizeForm, setFinalizeForm] = useState(initialFinalizeForm);
  const [disputeForm, setDisputeForm] = useState({ reason: "", message: "", resolutionNote: "" });
  const [claimCode, setClaimCode] = useState("");
  const [ratingForm, setRatingForm] = useState({ rating: "5", comment: "" });
  const nativeMediaEnabled = Capacitor.isNativePlatform() && isNativeMediaAvailable();

  const isCustomerMode = mode === "customer";
  const isAdminMode = mode === "admin";
  const isSellerMode = mode === "seller";
  // Dec 31 IA pass: admin repairs split into a list page and one detail
  // page per job with tab routes. Customer/seller keep the combined page.
  const isAdminList = isAdminMode && adminView === "list";
  const isAdminDetail = isAdminMode && adminView === "detail";
  const isCustomerDetail = isCustomerMode && Boolean(searchParams.get("repair"));
  const showTab = (tab) => !isAdminDetail || detailTab === tab;
  const repairParam = isAdminDetail ? routeParams.id || "" : searchParams.get("repair") || "";
  // Booking archives (MJ Jan 1, 2027): pending/active, completed, and
  // cancelled are separate pages. The list only ever shows its own
  // group, so a finished/cancelled job leaves Pending automatically.
  const archiveGroup = REPAIR_ARCHIVE_GROUPS[listView] ? listView : "pending";
  const isArchiveList = archiveGroup !== "pending";
  const archiveBasePath = isAdminMode ? "/admin/repairs" : "/repairs";
  const archiveTabs = [
    { key: "pending", label: "Pending", to: archiveBasePath, icon: Clock3 },
    { key: "completed", label: "Completed archive", to: `${archiveBasePath}/completed`, icon: Archive },
    { key: "cancelled", label: "Cancelled archive", to: `${archiveBasePath}/cancelled`, icon: Ban }
  ];

  const pageCopy = useMemo(() => {
    if (isAdminMode) {
      if (archiveGroup === "completed") {
        return {
          eyebrow: "Completed archive",
          title: "Completed bookings",
          description: "Finished jobs only, kept read-only: details, chat, pictures, payment, and warranty. Reopen a booking only if the unit comes back."
        };
      }
      if (archiveGroup === "cancelled") {
        return {
          eyebrow: "Cancelled archive",
          title: "Cancelled bookings",
          description: "Cancelled and rejected-quote bookings only, kept separate from completed work. Reopen one only if the customer wants to continue."
        };
      }
      return {
        eyebrow: "Repair control center",
        title: "Pending bookings",
        description: "Hindi pa tapos: new, accepted, diagnosis/repair, waiting parts, and ready for pickup. Completed and cancelled bookings move to their own archives."
      };
    }
    if (isSellerMode) {
      return {
        eyebrow: "Repair desk",
        title: "Repairs assigned to your store",
        description: "Handle diagnostics, send quotes, offer schedules, upload proof, and keep customers updated without losing the full service history."
      };
    }
    if (archiveGroup === "completed") {
      return {
        eyebrow: "Completed archive",
        title: "Your completed repairs",
        description: "Finished repairs only. Open one to review the details, pictures, payment, warranty, and chat history."
      };
    }
    if (archiveGroup === "cancelled") {
      return {
        eyebrow: "Cancelled archive",
        title: "Your cancelled repairs",
        description: "Cancelled bookings only, kept separate from your completed repairs. Message FixHub if you want to book again."
      };
    }
    return {
      eyebrow: "Repair booking",
      title: "Book a device repair and stay updated",
      description: "Send your issue details, attach damage photos or videos, approve the quote, chat about the request, and track the full repair timeline. Finished repairs move to the Completed archive."
    };
  }, [archiveGroup, isAdminMode, isSellerMode]);

  const selectedRepair = useMemo(
    () => repairRequests.find((repairRequest) => String(repairRequest._id) === String(repairParam)) || null,
    [repairParam, repairRequests]
  );
  const assignSellerOption = useMemo(
    () => (options.sellers || []).find((seller) => String(seller._id) === String(assignForm.sellerId)) || null,
    [assignForm.sellerId, options.sellers]
  );
  const assignServicePoints = assignSellerOption?.servicePoints || [];
  const managedServicePointSellerId = isSellerMode
    ? String(user?._id || "")
    : servicePointSellerId || selectedRepair?.seller?._id || assignForm.sellerId || "";
  const managedServicePointSeller = useMemo(
    () => (options.sellers || []).find((seller) => String(seller._id) === String(managedServicePointSellerId)) || null,
    [managedServicePointSellerId, options.sellers]
  );
  const managedServicePoints = managedServicePointSeller?.servicePoints || [];
  const servicePointDraftEntries = useMemo(() => parseServicePoints(servicePointDraft), [servicePointDraft]);

  const archiveCounts = useMemo(() => countRepairsByArchiveGroup(repairRequests), [repairRequests]);
  const groupStatusOptions = useMemo(
    () => [
      { value: "all", label: archiveGroup === "pending" ? "All pending statuses" : "All statuses in this archive" },
      ...REPAIR_STATUS_OPTIONS.filter((option) => REPAIR_ARCHIVE_GROUPS[archiveGroup].statuses.includes(option.value))
    ],
    [archiveGroup]
  );

  const visibleRepairs = useMemo(() => {
    const filtered = repairRequests.filter((repairRequest) => {
      if (getRepairArchiveGroup(repairRequest.status) !== archiveGroup) return false;
      if (!matchesRepairSearch(repairRequest, searchValue)) return false;
      if (statusFilter !== "all" && repairRequest.status !== statusFilter) return false;
      if (sellerFilter !== "all" && String(repairRequest.seller?._id || "") !== sellerFilter) return false;
      if (archiveGroup === "pending" && !matchesQueueView(repairRequest, queueView)) return false;
      return true;
    });
    if (sortOrder === "oldest") {
      return [...filtered].sort(
        (left, right) => new Date(left.updatedAt || left.createdAt || 0) - new Date(right.updatedAt || right.createdAt || 0)
      );
    }
    return filtered;
  }, [archiveGroup, queueView, repairRequests, searchValue, sellerFilter, sortOrder, statusFilter]);

  const stats = useMemo(() => buildBookingStats(repairRequests, isCustomerMode), [isCustomerMode, repairRequests]);
  const statCards = useMemo(() => {
    const meta = isCustomerMode ? customerStatMeta : isAdminMode ? adminStatMeta : sellerStatMeta;
    return meta.map((item) => ({ ...item, value: stats[item.key] || 0 }));
  }, [isAdminMode, isCustomerMode, stats]);
  const queueQuickFilters = useMemo(
    () => [
      { key: "all", label: "All pending", filter: "all", value: archiveCounts.pending },
      ...statCards.filter((card) => card.filter && card.filter !== "all" && card.filter !== "completed")
    ],
    [archiveCounts.pending, statCards]
  );

  const attachmentGroupsForMode = useMemo(() => {
    return isCustomerMode
      ? REPAIR_ATTACHMENT_GROUPS.filter((item) => item.uploadCategory === "reported_issue")
      : REPAIR_ATTACHMENT_GROUPS;
  }, [isCustomerMode]);

  // Phase 2: no product catalog. Parts are typed in by name in finalize.
  async function loadCatalogProducts() {
    return [];
  }

  async function loadWorkspaceData({ silent = false } = {}) {
    if (silent) setRefreshing(true);
    else setLoading(true);

    try {
      const [optionsResult, repairsResult, productsResult] = await Promise.allSettled([
        fetchRepairOptions(),
        fetchRepairRequests(mode, { limit: 100 }),
        loadCatalogProducts()
      ]);

      if (repairsResult.status === "rejected") {
        throw repairsResult.reason;
      }

      const nextRepairs = repairsResult.value;
      setOptions(optionsResult.status === "fulfilled" ? optionsResult.value || { sellers: [] } : { sellers: [] });
      setRepairRequests(sortRepairs(nextRepairs.repairRequests || []));
      setCatalogProducts(productsResult.status === "fulfilled" ? productsResult.value || [] : []);
      setError(
        optionsResult.status === "rejected"
          ? "Repairs loaded, but booking options could not load. Some selectors may be unavailable until you refresh."
          : (nextRepairs.repairRequests || []).length >= 100
            ? "Showing the latest 100 repairs. Use search or filters; older repairs may not be listed here."
            : ""
      );
    } catch (requestError) {
      setError(extractErrorMessage(requestError, "Unable to load repair workspace."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadWorkspaceData().catch(() => {});
  }, [mode]);

  useEffect(() => {
    if (isAdminList && repairParam) {
      navigate(`/admin/repairs/${repairParam}/overview`, { replace: true });
      return;
    }
    if (isAdminMode) {
      // Opening the detail page IS the Open step: always fetch the
      // detail once per booking so the server records adminOpenedAt
      // and returns the Accept step (list data alone stays Pending).
      const listed = repairRequests.find((r) => String(r._id) === String(repairParam));
      if (isAdminDetail && repairParam && detailFetchedRef.current !== `${repairParam}:${listed ? "listed" : "unlisted"}` && !(listed?.adminOpenedAt)) {
        detailFetchedRef.current = `${repairParam}:${listed ? "listed" : "unlisted"}`;
        fetchRepairRequest(repairParam)
          .then((repairRequest) => setRepairRequests((current) => upsertRepair(current, repairRequest)))
          .catch(() => setError("That repair link could not be opened. It may have been removed, or you may not have access to it."));
      }
      return;
    }
    if (!repairRequests.length) return;
    if (!repairParam) {
      // Sequential flow: Pending list first. Customer taps Open booking;
      // only then does the one current-step screen show.
      return;
    }

    const exists = repairRequests.some((repairRequest) => String(repairRequest._id) === String(repairParam));
    if (!exists) {
      fetchRepairRequest(repairParam)
        .then((repairRequest) => {
          setRepairRequests((current) => upsertRepair(current, repairRequest));
        })
        .catch(() => {
          setError("That repair link could not be opened. It may have been removed, or you may not have access to it.");
        });
    }
  }, [archiveGroup, isAdminDetail, isAdminList, isAdminMode, navigate, repairParam, repairRequests, setSearchParams]);

  useEffect(() => {
    if (!selectedRepair) return;
    // Refreshing the same repair replaces its object identity. Do not
    // wipe quote/finalize/dispute/rating drafts unless the user actually
    // switched to a different repair.
    const selectedRepairId = String(selectedRepair._id || "");
    if (initializedRepairIdRef.current === selectedRepairId) return;
    initializedRepairIdRef.current = selectedRepairId;

    setAssignForm({
      sellerId: selectedRepair.seller?._id || "",
      branchLabel: selectedRepair.branchLabel || ""
    });
    setSelectedSlotId((selectedRepair.availableSlots || []).find((slot) => slot.status === "available")?._id || "");
    setQuoteForm(buildDefaultQuoteForm(selectedRepair));
    setSlotDrafts(buildSlotDrafts(selectedRepair));
    setEditingSlotId("");
    setScheduleForm(buildDefaultScheduleForm(selectedRepair));
    setStatusOverrideValue(selectedRepair.status || "pending");
    setWorkflowStatusValue(
      ["reviewing", "scheduled", "in_progress", "waiting_parts", "ready_for_pickup"].includes(selectedRepair.status)
        ? selectedRepair.status
        : "reviewing"
    );
    setFinalizeForm(buildDefaultFinalizeForm(selectedRepair));
    setStatusNote("");
    setWorkflowStatusNote("");
    setQuoteResponseNote("");
    setSlotBookingNote("");
    setClaimCode("");
    setServicePointSellerId(selectedRepair.seller?._id || (isSellerMode ? user?._id || "" : ""));
    setRatingForm({
      rating: String(selectedRepair.rating?.rating || 5),
      comment: selectedRepair.rating?.comment || ""
    });
    setDisputeForm({
      reason: selectedRepair.dispute?.reason || "Needs admin review",
      message: selectedRepair.dispute?.message || "",
      resolutionNote: selectedRepair.dispute?.resolutionNote || ""
    });
  }, [isSellerMode, selectedRepair, user?._id]);

  useEffect(() => {
    setPaymentReason("");
    setMoreView(null);
    setConfirmAction(null);
    setBookingOpsReason("");
    setDepositAmountInput(selectedRepair?.depositAmount ? String(selectedRepair.depositAmount) : "");
  }, [selectedRepair?._id, selectedRepair?.status]);

  useEffect(() => {
    if (isAdminDetail && repairParam && detailTab !== "overview") {
      navigate(`/admin/repairs/${repairParam}/overview`, { replace: true });
    }
  }, [detailTab, isAdminDetail, navigate, repairParam]);

  useEffect(() => {
    if (!selectedRepair) return;
    setQuoteForm(buildDefaultQuoteForm(selectedRepair));
    setQuoteFree(Boolean(selectedRepair.quote?.isFreeQuote));
    setFreeReason(selectedRepair.quote?.freeReason || "");
    setDiagnosisEditReason("");
    setScheduleForm(buildDefaultScheduleForm(selectedRepair));
    setFinalizeForm(buildDefaultFinalizeForm(selectedRepair));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRepair?._id, selectedRepair?.status, selectedRepair?.process?.currentStep]);

  useEffect(() => {
    if (!assignForm.sellerId || assignForm.branchLabel || !assignServicePoints.length) return;
    setAssignForm((current) => (
      current.sellerId && !current.branchLabel
        ? { ...current, branchLabel: assignServicePoints[0] }
        : current
    ));
  }, [assignForm.branchLabel, assignForm.sellerId, assignServicePoints]);

  useEffect(() => {
    if (!managedServicePointSellerId || !managedServicePointSeller) {
      if (!managedServicePointSellerId) {
        setServicePointDraft("");
      }
      return;
    }

    setServicePointDraft(buildServicePointDraft(managedServicePoints));
  }, [managedServicePointSeller, managedServicePointSellerId, managedServicePoints]);

  function setSelectedRepairId(nextRepairId) {
    if (isAdminMode) {
      if (nextRepairId) navigate(`/admin/repairs/${nextRepairId}/overview`);
      return;
    }
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (nextRepairId) next.set("repair", nextRepairId);
      else next.delete("repair");
      return next;
    });
  }

  function syncUpdatedRepair(nextRepair) {
    if (!nextRepair?._id) return;
    setRepairRequests((current) => upsertRepair(current, nextRepair));
    if (nextRepair?.seller?._id && nextRepair.branchLabel) {
      setOptions((current) => ({
        ...current,
        sellers: (current.sellers || []).map((seller) => (
          String(seller._id) === String(nextRepair.seller._id)
            ? {
                ...seller,
                servicePoints: [...new Set([...(seller.servicePoints || []), nextRepair.branchLabel].filter(Boolean))]
              }
            : seller
        ))
      }));
    }
    if (!isAdminMode) setSelectedRepairId(nextRepair._id);
    setSlotDrafts(buildSlotDrafts(nextRepair));
  }

  async function runAction(key, requestFactory, fallbackMessage) {
    setBusyKey(key);
    setError("");
    setMessage("");

    try {
      const result = await requestFactory();
      if (result?.repairRequest) syncUpdatedRepair(result.repairRequest);
      const baseMessage = result?.message || fallbackMessage || "";
      const movedGroup = result?.repairRequest ? getRepairArchiveGroup(result.repairRequest.status) : "pending";
      setMessage(
        movedGroup === "completed"
          ? `${baseMessage} Moved to the Completed archive.`.trim()
          : movedGroup === "cancelled"
            ? `${baseMessage} Moved to the Cancelled archive.`.trim()
            : baseMessage
      );
      return result;
    } catch (requestError) {
      setError(extractErrorMessage(requestError, fallbackMessage || "Unable to complete this repair action."));
      return null;
    } finally {
      setBusyKey("");
    }
  }

  async function submitAccountBooking(fields, files) {
    const payload = new FormData();
    Object.entries(fields).forEach(([key, value]) => {
      payload.set(key, value ?? "");
    });
    (await compressImageFiles(files)).forEach((file) => payload.append("attachments", file));
    setBusyKey("create-booking");
    setError("");
    try {
      const result = await createRepairRequest(payload);
      if (result?.repairRequest) {
        syncUpdatedRepair(result.repairRequest);
        setMessage("Repair booking submitted.");
      }
      return {
        requestNumber: result?.repairRequest?.requestNumber || "",
        message: "Repair booking submitted. You can also follow it under My repairs."
      };
    } catch (requestError) {
      throw new Error(extractErrorMessage(requestError, "Repair booking could not be sent. Try again."));
    } finally {
      setBusyKey("");
    }
  }

  async function handleAttachmentUpload(category, files) {
    if (!selectedRepair?._id || !files.length) return false;
    const payload = new FormData();
    (await compressImageFiles(files)).forEach((file) => payload.append("attachments", file));
    const result = await runAction(`upload-${category}`, () => uploadRepairAttachments(selectedRepair._id, category, payload), "Repair attachments uploaded.");
    return Boolean(result?.repairRequest);
  }

  const repairListEmptyState = loading
    ? null
    : visibleRepairs.length
      ? null
      : archiveGroup === "completed"
        ? "No completed bookings match. Finished jobs appear here automatically."
        : archiveGroup === "cancelled"
          ? "No cancelled bookings match. Cancelled jobs appear here automatically."
          : "No pending bookings match. New bookings appear here first.";

  if (loading) {
    return <LoadingScreen label="Loading repair workspace..." />;
  }

  const availableSlots = (selectedRepair?.availableSlots || []).filter((slot) => slot.status === "available");
  const canCustomerRespondQuote = Boolean(isCustomerMode && selectedRepair?.permissions?.canApproveQuote);
  const canCustomerRate = Boolean(isCustomerMode && selectedRepair?.permissions?.canRate);
  const selectedIsArchived = Boolean(selectedRepair && isArchivedRepairStatus(selectedRepair.status));
  const selectedArchiveGroup = selectedRepair ? getRepairArchiveGroup(selectedRepair.status) : "pending";

  const canCustomerDispute = Boolean(isCustomerMode && selectedRepair?.permissions?.canSubmitDispute);
  const canSellerDispute = Boolean(isSellerMode && selectedRepair?.permissions?.canSubmitDispute);
  const canOperatorManage = Boolean(isAdminMode || isSellerMode);
  const canManageQuote = Boolean(selectedRepair?.permissions?.canManageQuote);
  const canManageSlots = Boolean(selectedRepair?.permissions?.canManageSlots);
  const canManageCompletion = Boolean(selectedRepair?.permissions?.canManageCompletion);
  const canAssignRepair = Boolean(selectedRepair?.permissions?.canAssign);
  const canOverrideStatus = Boolean(selectedRepair?.permissions?.canOverrideStatus);
  const canManageWorkflowStatus = Boolean(selectedRepair?.permissions?.canManageWorkflowStatus && isAdminMode);
  const canManageServicePoints = Boolean(selectedRepair?.permissions?.canManageServicePoints && (isAdminMode || isSellerMode));
  const selectedRepairSuggestedActions = selectedRepair?.suggestedActions || [];
  const processLocks = selectedRepair?.process?.locks || selectedRepair?.permissions?.locks || {};
  const paymentSettled = ["paid", "waived"].includes(selectedRepair?.quote?.paymentStatus);
  // Sequential Admin/customer flow (MJ, Jan 1, 2027): Pending -> Open
  // -> Accept -> Assign -> Diagnosis -> Quote -> Waiting -> Schedule
  // -> Start -> Finish -> Submit -> Approve -> Payment -> Claim ->
  // Complete -> Archive. One current screen + one sticky main button.
  // Progress header only; future screens stay hidden; secondary
  // tools (chat/history/correction) live behind More.
  const sequentialStep = (() => {
    if (!selectedRepair) return "pending";
    // In detail, Pending/Open means Admin has opened it: Accept is the
    // current step (never a blank Pending page with no main button).
    if (["pending", "open"].includes(selectedRepair.process?.currentStep) && (selectedRepair.status || "pending") === "pending") return "accept";
    if (selectedRepair.process?.currentStep) return selectedRepair.process.currentStep;
    const status = selectedRepair.status || "pending";
    const assignment = selectedRepair.assignment || {};
    const assignmentDone = assignment.assigneeType === "technician"
      ? assignment.responseStatus === "accepted"
      : assignment.assigneeType === "admin" || (assignment.assignedAt && assignment.responseStatus !== "declined");
    if (status === "pending") return "accept";
    if (status === "reviewing") return !assignmentDone ? "assign" : !String(selectedRepair.technicianNotes || "").trim() ? "diagnosis" : "quote";
    if (status === "quoted" || status === "rejected") return "waiting";
    if (status === "approved") return "schedule";
    if (status === "scheduled") return "start";
    if (status === "in_progress" || status === "waiting_parts") return String(selectedRepair.finalSummary || "").trim() ? "submit" : "finish";
    if (status === "for_approval") return "approve";
    if (status === "ready_for_pickup") return paymentSettled ? "claim" : "payment";
    return "archive";
  })();
  const seqIn = (...steps) => steps.includes(sequentialStep);
  const isSequentialDetail = Boolean(selectedRepair && (isAdminDetail || isCustomerMode));
  // One page per step (audit gap 12): detail shows ONLY the current
  // step card + progress + one sticky main button + Back + chat icon
  // + More. Secondary capabilities render only in their More view.
  // Seller combined page keeps its sections (not a detail step page).
  const oneStepDetail = Boolean(selectedRepair && (isAdminDetail || isCustomerDetail));
  const showStepPage = !oneStepDetail || !moreView;
  const showMoreSection = (key) => !oneStepDetail || moreView === key;
  const scheduleIsPast = Boolean(scheduleForm.scheduledAt && new Date(scheduleForm.scheduledAt).getTime() <= Date.now());
  const diagnosisAlreadySaved = Boolean(String(selectedRepair?.technicianNotes || "").trim());
  const diagnosisChanged = diagnosisAlreadySaved && finalizeForm.technicianNotes.trim() !== String(selectedRepair?.technicianNotes || "").trim();
  const STEP_INDEX_BY_STATUS = { pending: 0, reviewing: 3, quoted: 6, rejected: 6, approved: 7, scheduled: 8, in_progress: 9, waiting_parts: 9, for_approval: 11, ready_for_pickup: 12, completed: 15, cancelled: 15 };
  const currentStepIndex = selectedRepair?.process?.currentStepIndex ?? STEP_INDEX_BY_STATUS[selectedRepair?.status] ?? 0;
  const stepReached = (index) => currentStepIndex >= index;
  const ADMIN_TAB_MIN_STEP = { overview: 0, customer: 0, diagnosis: 4, payment: 5, warranty: 12, messages: 0, history: 15 };
  const isFutureAdminTab = false;
  const visibleAdminTabs = [];
  const allowedTransitions = selectedRepair?.process?.allowedTransitions || [];
  const allowedTransitionValues = new Set(allowedTransitions.map((transition) => transition.status || transition.to));
  const uploadLocked = (category) => {
    const status = selectedRepair?.status || "";
    if (category === "reported_issue") return !["pending", "reviewing"].includes(status);
    if (category === "before_repair") return !["pending", "reviewing", "approved", "scheduled", "in_progress", "waiting_parts"].includes(status);
    if (category === "diagnosis") return !["reviewing", "in_progress", "waiting_parts", "for_approval"].includes(status);
    if (category === "after_repair" || category === "proof_of_completion") return !["in_progress", "waiting_parts", "for_approval", "ready_for_pickup"].includes(status);
    return true;
  };
  const visibleUploadGroups = attachmentGroupsForMode.filter((group) => !uploadLocked(group.uploadCategory)).filter((group) => {
    if (isCustomerMode) {
      return group.uploadCategory === "reported_issue";
    }
    if (isAdminDetail) {
      if (seqIn("diagnosis")) return ["diagnosis", "before_repair"].includes(group.uploadCategory);
      if (seqIn("finish", "submit")) return ["diagnosis", "before_repair", "after_repair", "proof_of_completion"].includes(group.uploadCategory);
      return false;
    }
    if (isCustomerMode) return seqIn("accept", "assign", "diagnosis");
    return true;
  });
  const attachmentGalleryGroups = REPAIR_ATTACHMENT_GROUPS
    .map((group) => ({
      ...group,
      attachments: selectedRepair?.attachments?.[group.key] || []
    }))
    .filter((group) => group.attachments.length)
    .filter((group) => {
      return true;
    });
  const draftQuoteTotal = safeNumber(quoteForm.laborFee) + safeNumber(quoteForm.partsFee) + safeNumber(quoteForm.otherFee);
  const slotStatusSummary = buildSlotStatusSummary(selectedRepair?.availableSlots || []);
  const customerLatestUpdate = getCustomerLatestUpdate(selectedRepair);
  const customerPrimaryAction = getCustomerPrimaryAction(selectedRepair);
  const queueSignals = [
    { label: "Customer contact", value: selectedRepair?.contactNumber || "No contact number", tone: selectedRepair?.contactNumber ? "emerald" : "amber" },
    selectedRepair?.queueFlags?.isOverdue
      ? { label: "SLA", value: "Overdue, admin attention recommended", tone: "rose" }
      : { label: "SLA", value: selectedRepair?.dueAt ? `Due ${formatRepairDateTime(selectedRepair.dueAt)}` : "No deadline set", tone: "white" },
    selectedRepair?.queueFlags?.isWaitingCustomerApproval
      ? { label: "Approval", value: "Waiting for customer quote approval", tone: "amber" }
      : { label: "Approval", value: selectedRepair?.quote?.status === "approved" ? "Quote approved" : "No pending approval", tone: "white" },
    selectedRepair?.queueFlags?.isWaitingParts
      ? { label: "Parts", value: "Waiting for inventory or replacement parts", tone: "amber" }
      : { label: "Parts", value: "Parts stage clear", tone: "white" },
    selectedRepair?.queueFlags?.isReadyForPickup
      ? { label: "Release", value: "Ready for pickup with claim code", tone: "emerald" }
      : { label: "Release", value: selectedRepair?.claim?.hasOtp || selectedRepair?.claim?.otp ? "Claim code generated" : "Not yet ready for pickup", tone: "white" },
    selectedRepair?.queueFlags?.isDisputed
      ? { label: "Dispute", value: "Open and waiting for admin resolution", tone: "rose" }
      : { label: "Dispute", value: "No active dispute", tone: "white" }
  ];

  const alertSignals = queueSignals.filter((signal) => signal.tone === "rose" || signal.tone === "amber");

  function updateSlotDraft(slotId, field, nextValue) {
    setSlotDrafts((current) => ({
      ...current,
      [slotId]: {
        ...(current[slotId] || {}),
        [field]: nextValue
      }
    }));
  }

  function scrollToSection(sectionId) {
    if (typeof document === "undefined") return;
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function applySlotPreset(preset) {
    const nextBaseDate = preset === "preferred"
      ? selectedRepair?.preferredScheduleAt || selectedRepair?.scheduledAt || new Date()
      : new Date();
    const startAt = new Date(nextBaseDate);

    if (Number.isNaN(startAt.getTime())) {
      return;
    }

    if (preset === "block-next-hour") {
      startAt.setMinutes(0, 0, 0);
      startAt.setHours(startAt.getHours() + 1);
    }

    const endAt = new Date(startAt.getTime() + 60 * 60 * 1000);

    setSlotForm({
      label: preset === "preferred" ? "Customer preferred window" : "Shop unavailable",
      startAt: toDateTimeInputValue(startAt),
      endAt: toDateTimeInputValue(endAt),
      note: preset === "preferred"
        ? "Prefilled from the preferred repair date so the desk can confirm or adjust it."
        : "Temporarily blocked for shop downtime, off-site work, or a fully booked hour.",
      status: preset === "preferred" ? "available" : "unavailable"
    });
  }

  function handleSuggestedAction(actionKey) {
    if (!selectedRepair) return;

    if (actionKey === "open_chat") {
      handleOpenRepairChat(selectedRepair);
      return;
    }

    if (isAdminMode) {
      scrollToSection("sequential-current-screen");
      return;
    }
    const sectionMap = {
      approve_quote: "repair-quote",
      book_slot: "repair-schedule",
      upload_proof: "repair-uploads",
      claim_with_otp: "repair-claim",
      rate_service: "repair-rating",
      prepare_quote: "repair-quote",
      manage_slots: "repair-schedule",
      manage_service_points: "repair-service-points",
      update_workflow_stage: "repair-seller-stage",
      update_diagnosis: "repair-uploads",
      assign_repair: "repair-admin-controls",
      override_status: "repair-admin-controls",
      review_audit: "repair-history"
    };

    scrollToSection(sectionMap[actionKey] || "repair-detail");
  }

  const clickSequentialMain = () => {
    // Sticky main button triggers the current step's own action
    // (which opens its confirm sheet where required). Never scroll-only.
    const target = document.getElementById("sequential-main-action");
    if (target && !target.disabled) target.click();
  };
  const sequentialMainAction = (() => {
    if (!selectedRepair || !oneStepDetail || moreView) return null;
    if (isAdminDetail) {
      const byStep = {
        accept: { label: "Accept booking", onClick: () => handleAcceptBooking(selectedRepair) },
        assign: selectedRepair.assignment?.responseStatus === "pending"
          ? { label: "Waiting for technician · Change assignment", onClick: () => setMoreView("assign") }
          : { label: "Save assignment", onClick: clickSequentialMain },
        diagnosis: { label: "Save diagnosis", onClick: clickSequentialMain, disabled: !finalizeForm.technicianNotes.trim() || (diagnosisChanged && !diagnosisEditReason.trim()) },
        quote: { label: "Send quote", onClick: clickSequentialMain, disabled: draftQuoteTotal <= 0 && !(quoteFree && freeReason.trim()) },
        // Waiting (Admin): no main button. Chat icon only, secondary.
        waiting: null,
        schedule: { label: "Confirm schedule", onClick: clickSequentialMain, disabled: !scheduleForm.scheduledAt || scheduleIsPast },
        start: { label: "Start repair", onClick: () => askConfirm({
          title: "Start repair?",
          summary: <p>Quote is approved, schedule is confirmed{selectedRepair.scheduledAt ? ` for ${formatRepairDateTime(selectedRepair.scheduledAt)}` : ""}, and repair starts now.</p>,
          confirmLabel: "Start repair",
          run: () => runAction("next-status", () => updateRepairStatus(selectedRepair._id, { status: "in_progress", note: "Repair started.", summary: "Quote approved and schedule confirmed; repair starts now.", confirmIrreversible: true }), "Repair started.")
        }) },
        finish: { label: selectedRepair.status === "waiting_parts" ? "Save finish summary" : "Save finish summary", onClick: clickSequentialMain, disabled: !finalizeForm.finalSummary.trim() },
        submit: selectedRepair.assignment?.assigneeType === "technician" && selectedRepair.assignment?.responseStatus === "accepted"
          ? null
          : { label: "Submit finished work", onClick: clickSequentialMain, disabled: !finalizeForm.finalSummary.trim() },
        approve: { label: "Approve finished work", onClick: clickSequentialMain },
        payment: { label: "Save payment", onClick: clickSequentialMain },
        claim: { label: "Verify claim release", onClick: clickSequentialMain, disabled: !claimCode.trim() },
        archive: selectedIsArchived
          ? { label: "Reopen booking", onClick: () => { setReopenTarget(selectedRepair); setReopenNote(""); window.scrollTo({ top: 0, behavior: "smooth" }); } }
          : null
      };
      return byStep[sequentialStep] || null;
    }
    // Customer detail: main button only when the customer must act.
    const quoteTotal = selectedRepair.quote?.approvedAmount || selectedRepair.quote?.total || 0;
    const customerByStep = {
      waiting: canCustomerRespondQuote
        ? { label: `Approve ${peso(quoteTotal)}`, onClick: () => askConfirm({
            title: `Approve ${peso(quoteTotal)}?`,
            summary: <p>Total {peso(quoteTotal)}. Decision is final after submit and cannot be changed in place.</p>,
            confirmLabel: "Approve",
            run: () => runAction("repair-quote-approve", () => respondRepairQuote(selectedRepair._id, { decision: "approve", note: quoteResponseNote, confirmIrreversible: true }), "Repair quote approved.")
          }) }
        : null,
      schedule: availableSlots.length
        ? { label: "Book this time", onClick: clickSequentialMain, disabled: !selectedSlotId || selectedRepair.status !== "approved" }
        : null,
      archive: canCustomerRate ? { label: "Submit rating", onClick: clickSequentialMain } : null
    };
    return customerByStep[sequentialStep] || null;
  })();

  return (
    <div className={classNames("space-y-6 pb-32", isCustomerMode ? "page-shell py-6 sm:py-10" : "", isNativeApp ? "space-y-4 pb-36" : "")}>
      {isAdminMode ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="fx-eyebrow">{isAdminDetail ? "Repair job" : "Admin"}</p>
              <h1 className="mt-1 truncate text-2xl font-black tracking-tight text-white sm:text-3xl">
                {isAdminDetail ? (selectedRepair ? getRepairTitle(selectedRepair) : "Repair job") : archiveGroup === "completed" ? "Completed archive" : archiveGroup === "cancelled" ? "Cancelled archive" : "Pending bookings"}
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                {isAdminDetail
                  ? selectedRepair
                    ? `${selectedRepair.requestNumber} · ${selectedRepair.customerName || selectedRepair.customer?.name || "Customer"} · ${selectedRepair.contactNumber || "no contact number"}`
                    : "Loading this repair..."
                  : archiveGroup === "pending"
                    ? "Hindi pa tapos. Open a booking, then finish one step at a time."
                    : "Read-only archive. Tap a job to review it, or reopen it if the unit comes back."}
              </p>
            </div>
            {!isAdminDetail ? (
              <button type="button" onClick={() => setFilterOpen(true)} className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10">
                <Filter size={15} /> Filter
              </button>
            ) : null}
          </div>
        </div>
      ) : isCustomerDetail ? null : (
      <section className={classNames("glass-panel rounded-[32px] p-6 shadow-ambient", isNativeApp ? "rounded-[28px] p-4" : "")}>
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.3em] text-slate-400">{pageCopy.eyebrow}</p>
            <h1 className={classNames("mt-2 font-semibold text-white", isNativeApp ? "text-[1.9rem] leading-tight" : "text-3xl")}>{pageCopy.title}</h1>
            <p className={classNames("mt-3 max-w-4xl text-sm leading-7 text-slate-300", isNativeApp ? "leading-6" : "")}>{pageCopy.description}</p>
          </div>
          <div className={classNames("flex flex-wrap gap-2", isNativeApp ? "w-full" : "")}>
            <button type="button" onClick={() => loadWorkspaceData({ silent: true }).catch(() => {})} className={classNames("inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10", isNativeApp ? "flex-1 justify-center" : "")}>
              {refreshing ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCcw size={15} />}
              Refresh
            </button>
            <button type="button" onClick={() => setFilterOpen(true)} className={classNames("inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10", isNativeApp ? "flex-1 justify-center" : "")}>
              <Filter size={15} /> Filter
            </button>
            {isCustomerMode && archiveGroup === "pending" ? (
              <button type="button" onClick={() => setBookingOpen((current) => !current)} className={classNames("inline-flex items-center gap-2 rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-600", isNativeApp ? "flex-1 justify-center" : "")}>
                <Plus size={15} />
                {bookingOpen ? "Hide booking form" : "New repair booking"}
              </button>
            ) : null}
          </div>
        </div>
      </section>
      )}

      {error ? <div className="rounded-2xl bg-rose-500/10 px-4 py-3 text-sm text-rose-100">{error}</div> : null}
      {message ? <div className="rounded-2xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">{message}</div> : null}

      {isCustomerMode && !isCustomerDetail && archiveGroup === "pending" && bookingOpen ? (
        <SectionCard
          eyebrow="New booking"
          title="Book a repair"
          description="Final price is confirmed after check-up."
          className={isNativeApp ? "rounded-[28px] p-4" : ""}
        >
          <BookingWizard
            services={options.services?.length ? options.services : FALLBACK_REPAIR_SERVICES}
            account
            initialName={user?.name || ""}
            initialContact={user?.phone || user?.contactNumber || ""}
            storageKey="fixhub-booking-submission-key-account"
            trackHref="/repairs"
            chatHref="/messages"
            onSubmit={submitAccountBooking}
          />
        </SectionCard>
      ) : null}

      {!isAdminMode && !isAdminDetail && !isCustomerDetail ? (
        <nav aria-label="Booking pages" className="fx-slide-row max-w-full">
          {archiveTabs.map(({ key, label, to, icon: Icon }) => (
            <Link
              key={key}
              to={to}
              aria-current={archiveGroup === key ? "page" : undefined}
              className={classNames(
                "inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-bold transition",
                archiveGroup === key
                  ? "border-brand-400/50 bg-brand-500/20 text-white"
                  : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
              )}
            >
              <Icon size={16} /> {label}
              <span className="rounded-full bg-slate-950/50 px-2 py-0.5 text-xs text-slate-100">{archiveCounts[key]}</span>
            </Link>
          ))}
        </nav>
      ) : null}

      {reopenTarget ? (
        <section aria-label="Reopen booking" className="rounded-[24px] border border-amber-300/30 bg-amber-400/10 p-4">
          <p className="font-bold text-white">Reopen {reopenTarget.requestNumber || getRepairTitle(reopenTarget)}?</p>
          <p className="mt-1 text-sm leading-6 text-amber-100">
            It moves back to Pending bookings ({getRepairReopenStatus(reopenTarget.status) === "in_progress" ? "repair in progress" : "for review"}).
            The old history, payment, and warranty record stay saved.
          </p>
          <label className="mt-3 block space-y-2">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-100">Reason for reopening (required)</span>
            <input
              value={reopenNote}
              onChange={(event) => setReopenNote(event.target.value)}
              placeholder="Example: warranty comeback, same issue returned"
              className={inputClassName()}
            />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busyKey === `reopen-${reopenTarget._id}` || !reopenNote.trim()}
              onClick={() => askConfirm({
                title: "Reopen booking?",
                summary: <p>Reason: {reopenNote.trim()}. Old history stays saved.</p>,
                confirmLabel: "Confirm reopen",
                run: handleReopenBooking
              })}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-amber-500 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60 sm:flex-none"
            >
              {busyKey === `reopen-${reopenTarget._id}` ? <LoaderCircle size={15} className="animate-spin" /> : <ArchiveRestore size={15} />}
              Confirm reopen
            </button>
            <button
              type="button"
              onClick={() => { setReopenTarget(null); setReopenNote(""); }}
              className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white"
            >
              Cancel
            </button>
          </div>
        </section>
      ) : null}

      {filterOpen && !isAdminDetail && !isCustomerDetail ? createPortal(
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label="Filter bookings">
          <button type="button" aria-label="Close filter" onClick={() => setFilterOpen(false)} className="absolute inset-0 cursor-default" />
          <div className="relative max-h-[88vh] w-full max-w-md overflow-y-auto rounded-[24px] border border-white/15 bg-slate-950 p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-extrabold text-white">Filter</h2>
              <button type="button" onClick={() => setFilterOpen(false)} className="inline-flex min-h-[44px] items-center rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white">Done</button>
            </div>
            <nav aria-label="Booking pages" className="mt-4 flex flex-wrap gap-2">
              {archiveTabs.map(({ key, label, to, icon: Icon }) => (
                <Link key={key} to={to} onClick={() => setFilterOpen(false)} aria-current={archiveGroup === key ? "page" : undefined} className={classNames("inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 py-2 text-sm font-bold transition", archiveGroup === key ? "border-brand-400/50 bg-brand-500/20 text-white" : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10")}>
                  <Icon size={15} /> {label}
                  <span className="rounded-full bg-slate-950/50 px-2 py-0.5 text-xs text-slate-100">{archiveCounts[key]}</span>
                </Link>
              ))}
            </nav>
            <div className="mt-4">
            <div className={classNames("space-y-4", isNativeApp ? "space-y-3" : "")}>
              <label className={classNames("flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5", isNativeApp ? "px-3 py-2.5" : "px-4 py-3")}>
                <Search size={15} className="text-slate-400" />
                <input value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Search request number, issue, device, customer" className={classNames("w-full bg-transparent text-white outline-none placeholder:text-slate-500", isNativeApp ? "text-xs" : "text-sm")} />
              </label>
              <div className={classNames("grid gap-3 sm:grid-cols-2 xl:grid-cols-1", isNativeApp ? "gap-2" : "")}>
                <Field label="Status filter">
                  <div className="relative">
                    <Filter size={14} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
                    <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={inputClassName("pl-11")}>
                      {groupStatusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </div>
                </Field>
                <Field label="Sort by">
                  <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} className={inputClassName()}>
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                  </select>
                </Field>
              </div>
              {archiveGroup === "pending" ? (
              <div>
                <p className="text-xs uppercase tracking-[0.24em] text-slate-500">Quick pending filters</p>
                <div className="fx-slide-row mt-3">
                  {queueQuickFilters.map((filterOption) => (
                    <button
                      key={filterOption.key}
                      type="button"
                      onClick={() => setQueueView(filterOption.filter || "all")}
                      className={classNames(
                        "inline-flex items-center gap-2 rounded-full border transition",
                        isNativeApp ? "px-2.5 py-1.5 text-[11px]" : "px-3 py-2 text-xs",
                        queueView === filterOption.filter
                          ? "border-brand-400/40 bg-brand-500/15 text-white"
                          : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                      )}
                    >
                      <span>{filterOption.label}</span>
                      <span className="rounded-full bg-slate-950/40 px-2 py-0.5 text-[11px] text-slate-200">{filterOption.value}</span>
                    </button>
                  ))}
                </div>
              </div>
              ) : null}
            </div>

            </div>
            <button type="button" onClick={() => loadWorkspaceData({ silent: true }).catch(() => {})} className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10">
              {refreshing ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCcw size={15} />} Refresh
            </button>
          </div>
        </div>, document.body
      ) : null}

      <div className={classNames("grid gap-6", isAdminMode || isCustomerDetail ? "" : "xl:grid-cols-[340px_minmax(0,1fr)]", isNativeApp ? "gap-4" : "")}>
        {!isAdminDetail && !isCustomerDetail ? (
        <aside className="space-y-4">
            <div className={isAdminList ? "grid gap-3 md:grid-cols-2 2xl:grid-cols-3" : "space-y-3"}>
              {visibleRepairs.map((repairRequest) => (
                <QueueCard
                  key={repairRequest._id}
                  repairRequest={repairRequest}
                  isCustomerMode={isCustomerMode}
                  isActive={String(repairRequest._id) === String(repairParam)}
                  onClick={() => setSelectedRepairId(repairRequest._id)}
                  onAccept={handleAcceptBooking}
                  onReopen={(repair) => { setReopenTarget(repair); setReopenNote(""); setError(""); }}
                  accepting={busyKey === `accept-${repairRequest._id}`}
                  onMessage={(repair) => {
                    if (mode === "admin") navigate(`/admin/repairs/${repair._id}/messages`);
                    else handleOpenRepairChat(repair);
                  }}
                />
              ))}
            {repairListEmptyState ? (
              <div className={classNames("glass-panel border border-dashed border-white/10 text-slate-400 shadow-ambient", isNativeApp ? "rounded-[22px] p-4 text-xs" : "rounded-[28px] p-5 text-sm")}>
                {repairListEmptyState}
              </div>
            ) : null}
          </div>
        </aside>
        ) : null}

        {!isAdminList ? (
        <main className={classNames("space-y-6", isNativeApp ? "space-y-4" : "")}>
          {oneStepDetail ? (
            <div className="flex items-center gap-2">
              {isAdminDetail ? (
                <Link to="/admin/repairs" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-slate-300 underline underline-offset-4">Back to list</Link>
              ) : (
                <button type="button" onClick={() => setSelectedRepairId("")} className="inline-flex min-h-[44px] items-center text-sm font-semibold text-slate-300 underline underline-offset-4">Back to list</button>
              )}
              <span className="flex-1" />
              <button type="button" aria-label="Chat" onClick={() => handleOpenRepairChat(selectedRepair)} className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white transition hover:bg-white/10">
                <MessageSquare size={17} />
              </button>
              <button type="button" onClick={() => setMoreView(moreView ? null : "menu")} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10">
                <MoreHorizontal size={16} /> {moreView ? "Back to step" : "More"}
              </button>
            </div>
          ) : null}
          {oneStepDetail && moreView === "menu" ? (
            <section className="fx-card rounded-[24px] p-4" aria-label="More">
              <h2 className="text-lg font-extrabold text-white">More</h2>
              <div className="mt-3 grid gap-2">
                {[
                  ["details", "Customer / unit details"],
                  ...(isAdminMode ? [["correction", "Correction / cancel booking"]] : []),
                  ...(isAdminMode && selectedRepair.assignment?.assignedAt ? [["assign", "Assignment correction"]] : []),
                  ...(isAdminMode && diagnosisAlreadySaved ? [["diagnosis", "Diagnosis"]] : []),
                  ...(isAdminMode ? [["booking-ops", "Customer confirmation / deposit"]] : []),
                  ...(isAdminMode && canManageSlots ? [["slots", "Schedule slots"]] : []),
                  ["dispute", "Dispute"],
                  ["chat", "Chat"],
                  ["media", "Pictures / videos"],
                  ["history", "History"],
                  ...(isAdminMode ? [["tools", "Costing / warranty / templates"]] : []),
                  ...(isAdminMode && selectedRepair.finalApproval?.status === "approved" ? [["earnings", "Earnings / payout"]] : [])
                ].map(([key, label]) => (
                  <button key={key} type="button" onClick={() => setMoreView(key)} className="flex min-h-[52px] items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-left text-sm font-semibold text-white transition hover:bg-white/10">
                    {label} <ArrowUpRight size={15} className="text-slate-400" />
                  </button>
                ))}
                <button type="button" onClick={() => printRepairReceipt(selectedRepair)} className="flex min-h-[52px] items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-left text-sm font-semibold text-white transition hover:bg-white/10">
                  <Printer size={15} /> Receipt
                </button>
                <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(selectedRepair.requestNumber || ""); setMessage(`Copied ${selectedRepair.requestNumber}`); } catch { setError(`Copy failed. Request number: ${selectedRepair.requestNumber || "not available"}`); } }} className="flex min-h-[52px] items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-left text-sm font-semibold text-white transition hover:bg-white/10">
                  <Copy size={15} /> Copy request number
                </button>
                {isAdminMode && selectedRepair.contactNumber ? (
                  <a href={`tel:${String(selectedRepair.contactNumber).replace(/[^+\d]/g, "")}`} className="flex min-h-[52px] items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/10">
                    <Phone size={15} /> Call customer
                  </a>
                ) : null}
                <button type="button" onClick={() => loadWorkspaceData({ silent: true }).catch(() => {})} className="flex min-h-[52px] items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-left text-sm font-semibold text-white transition hover:bg-white/10">
                  {refreshing ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCcw size={15} />} Refresh
                </button>
                <Link to={`${archiveBasePath}/${selectedArchiveGroup}`} className="flex min-h-[52px] items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/10">
                  <Archive size={15} /> Open {selectedArchiveGroup} archive
                </Link>
              </div>
            </section>
          ) : null}
          {selectedRepair && selectedIsArchived && showStepPage ? (
            <section
              aria-label="Archived booking"
              className={classNames(
                "rounded-[24px] border p-4",
                selectedArchiveGroup === "completed"
                  ? "border-emerald-300/30 bg-emerald-400/10"
                  : "border-rose-300/30 bg-rose-400/10"
              )}
            >
              <p className="flex items-center gap-2 font-bold text-white">
                <Archive size={16} />
                {selectedArchiveGroup === "completed" ? "Completed archive — read-only" : "Cancelled archive — read-only"}
              </p>
              <p className="mt-1 text-sm leading-6 text-slate-200">
                {selectedArchiveGroup === "completed"
                  ? `Completed ${selectedRepair.completedAt ? formatRepairDateTime(selectedRepair.completedAt) : ""}. Details, chat, pictures, payment, and warranty are in More.`
                  : `Closed ${selectedRepair.cancelledAt ? formatRepairDateTime(selectedRepair.cancelledAt) : ""}. Details and chat history are in More.`}
                {isAdminMode ? " Reopen only if the unit comes back or the customer continues." : ""}
              </p>
            </section>
          ) : null}
          {selectedRepair ? (
            <fieldset
              disabled={Boolean(isAdminMode && selectedIsArchived)}
              className="m-0 min-w-0 space-y-6 border-0 p-0"
              aria-label={isAdminMode && selectedIsArchived ? "Archived repair record, read-only" : undefined}
            >
              {isCustomerDetail && showStepPage ? (
                <>
                  <RepairProcessWizard repair={selectedRepair} role="customer" />
                  {!seqIn("waiting", "schedule", "payment", "claim", "archive") ? (
                    <section id="sequential-current-screen" className="fx-card scroll-mt-24 rounded-[24px] p-4" aria-label="Current step">
                      <h2 className="text-xl font-extrabold text-white">Hintay kay FixHub</h2>
                      <p className="mt-1 text-sm leading-6 text-slate-300">{getCustomerFriendlyWaitingText(selectedRepair)}</p>
                      <p className="mt-2 text-sm text-slate-400">{getRepairTitle(selectedRepair)} • {selectedRepair.requestNumber}</p>
                      {customerLatestUpdate ? <p className="mt-2 text-sm text-slate-300">Latest: {customerLatestUpdate.label}</p> : null}
                    </section>
                  ) : null}
                </>
              ) : null}
              {isAdminDetail ? (
                <>
                  {showStepPage ? <RepairProcessWizard repair={selectedRepair} role="admin" /> : null}
                  {showStepPage && (seqIn("start", "waiting") || (sequentialStep === "submit" && selectedRepair.assignment?.assigneeType === "technician" && selectedRepair.assignment?.responseStatus === "accepted")) ? (
                    <section id="sequential-current-screen" className="fx-card scroll-mt-24 rounded-[24px] p-4" aria-label="Current step">
                      <h2 className="text-xl font-extrabold text-white">
                        {sequentialStep === "waiting" ? "Hintay kay customer" : sequentialStep === "start" ? "Start repair" : sequentialStep === "archive" ? "Archive" : "Submit finished work"}
                      </h2>
                      <p className="mt-1 text-sm leading-6 text-slate-300">
                        {getRepairTitle(selectedRepair)} • {selectedRepair.requestNumber} • {selectedRepair.customerName || selectedRepair.customer?.name || "Customer"}
                      </p>
                      {sequentialStep === "waiting" ? (
                        <p className="mt-3 rounded-2xl border border-white/10 bg-white/5 p-3 text-sm leading-6 text-slate-300">
                          Waiting for {selectedRepair.customerName || selectedRepair.customer?.name || "customer"} — quote {peso(selectedRepair.quote?.total || 0)} sent{selectedRepair.quote?.sentAt ? ` ${formatRepairDateTime(selectedRepair.quote.sentAt)}` : ""}. Schedule opens after the customer approves. Withdrawal is in More → Correction, with a reason.
                        </p>
                      ) : null}
                      {sequentialStep === "start" ? (
                        <p className="mt-3 rounded-2xl border border-white/10 bg-white/5 p-3 text-sm leading-6 text-slate-300">
                          Booked time: <strong className="text-white">{selectedRepair.scheduledAt ? formatRepairDateTime(selectedRepair.scheduledAt) : "Not set"}</strong>. Quote {peso(selectedRepair.quote?.approvedAmount || selectedRepair.quote?.total || 0)} approved.
                        </p>
                      ) : null}
                      {sequentialStep === "submit" ? (
                        <p className="mt-3 rounded-2xl border border-white/10 bg-white/5 p-3 text-sm leading-6 text-slate-300">Technician finishes and submits the work. Admin approval opens only after submit.</p>
                      ) : null}
                      {sequentialStep === "archive" ? (
                        <p className="mt-3 rounded-2xl border border-white/10 bg-white/5 p-3 text-sm leading-6 text-slate-300">Read-only summary. Details, history, and receipt are in More.</p>
                      ) : null}
                    </section>
                  ) : null}
                  {showStepPage && !selectedIsArchived && seqIn("assign", "approve") ? (
                    <Suspense fallback={null}>
                      <AssignTechnicianPanel
                        repair={selectedRepair}
                        variant={sequentialStep === "approve" ? "approve" : "assign"}
                        onChanged={(updated) => { if (updated) setRepairRequests((current) => upsertRepair(current, updated)); loadWorkspaceData({ silent: true }).catch(() => {}); }}
                      />
                    </Suspense>
                  ) : null}
                  {showMoreSection("assign") && !selectedIsArchived && selectedRepair.assignment?.assignedAt ? (
                    <Suspense fallback={null}>
                      <AssignTechnicianPanel
                        repair={selectedRepair}
                        variant="correction"
                        onChanged={(updated) => { if (updated) setRepairRequests((current) => upsertRepair(current, updated)); loadWorkspaceData({ silent: true }).catch(() => {}); }}
                      />
                    </Suspense>
                  ) : null}
                  {showMoreSection("earnings") && selectedRepair.finalApproval?.status === "approved" ? (
                    <Suspense fallback={null}>
                      <AssignTechnicianPanel
                        repair={selectedRepair}
                        variant="earnings"
                        onChanged={(updated) => { if (updated) setRepairRequests((current) => upsertRepair(current, updated)); loadWorkspaceData({ silent: true }).catch(() => {}); }}
                      />
                    </Suspense>
                  ) : null}
                  {showMoreSection("details") ? (
                    <SectionCard eyebrow="Customer / Unit" title="Who and what unit" description="Customer contact and the exact unit received.">
                      <div className="grid gap-4 xl:grid-cols-2">
                        <div className="rounded-[24px] border border-white/10 bg-white/5 p-4">
                          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Customer</p>
                          <div className="mt-3 space-y-3 text-sm text-slate-300">
                            <p>Name: {selectedRepair.customerName || selectedRepair.customer?.name || selectedRepair.customer?.email || "Customer"}</p>
                            <p>Primary contact: {selectedRepair.contactNumber || "Not set"}</p>
                            <p>Alternate: {selectedRepair.alternateContact || "Not provided"}</p>
                            <p>Service method: {humanizePickupMethod(selectedRepair.pickupMethod)}</p>
                            <p>Schedule: {getRepairScheduleLabel(selectedRepair)}</p>
                          </div>
                        </div>
                        <div className="rounded-[24px] border border-white/10 bg-white/5 p-4">
                          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Unit and issue</p>
                          <p className="mt-3 text-lg font-semibold text-white">{getRepairTitle(selectedRepair)}</p>
                          <p className="mt-3 text-sm leading-7 text-slate-300">{selectedRepair.issueDescription}</p>
                          <div className="mt-4 space-y-2 text-sm text-slate-400">
                            <p>Type: {selectedRepair.device?.type || "Not set"}</p>
                            <p>Serial: {selectedRepair.device?.serialNumber || "Not set"}</p>
                            <p>Color: {selectedRepair.device?.color || "Not set"}</p>
                            <p>Accessories: {selectedRepair.device?.accessories || "Not listed"}</p>
                          </div>
                        </div>
                      </div>
                    </SectionCard>
                  ) : null}
                </>
              ) : null}
              {!isAdminDetail && (!isCustomerMode || (isCustomerDetail && showMoreSection("details"))) ? (
              <SectionCard
                sectionId="repair-detail"
                eyebrow={isCustomerMode ? "Your repair at a glance" : "Repair detail"}
                title={getRepairTitle(selectedRepair)}
                description={isCustomerMode ? "Customer and unit details for this booking." : "Everything about this repair booking stays in one place: diagnosis, quote, schedule, uploads, timeline, warranty, and chat."}
                actions={
                  !isCustomerMode ? (
                    <>
                      <button type="button" onClick={() => printRepairReceipt(selectedRepair)} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10">
                        <Printer size={15} />
                        Print receipt
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            try {
                              await navigator.clipboard.writeText(selectedRepair.requestNumber || "");
                              setMessage(`Copied ${selectedRepair.requestNumber}`);
                            } catch {
                              setError(`Copy failed. Request number: ${selectedRepair.requestNumber || "not available"}`);
                            }
                          } catch {
                            setError(`Copy failed. Request number: ${selectedRepair.requestNumber || "not available"}`);
                          }
                        }}
                        className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10"
                      >
                        <Copy size={15} />
                        Copy request number
                      </button>
                    </>
                  ) : null
                }
              >
                {isCustomerMode ? (
                  <div className={classNames("space-y-5", isNativeApp ? "space-y-4" : "")}>
                      <div className={classNames("grid gap-4 xl:grid-cols-2 2xl:grid-cols-4", isNativeApp ? "gap-2" : "")}>
                        <DetailMeta label="Request number" value={selectedRepair.requestNumber} icon={ClipboardList} />
                        <DetailMeta label="Repair shop" value="FixHub Isabela, Aurora, Isabela" icon={UserRound} />
                        <DetailMeta label="Branch / service point" value={selectedRepair.branchLabel || humanizePickupMethod(selectedRepair.pickupMethod)} icon={MapPin} />
                        <DetailMeta label="Schedule" value={getRepairScheduleLabel(selectedRepair)} icon={CalendarRange} />
                      </div>
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <StatusBadge status={selectedRepair.status} label={getCustomerFriendlyStatusLabel(selectedRepair.status)} />
                        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200">{humanizePickupMethod(selectedRepair.pickupMethod)}</span>
                        {selectedRepair.dispute?.status === "open" ? <span className="rounded-full border border-rose-400/20 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-100">Dispute open</span> : null}
                        {selectedRepair.claim?.hasOtp || selectedRepair.claim?.otp ? <span className="rounded-full border border-cyan-400/20 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-100">Claim code {selectedRepair.claim?.otp ? "ready" : "appears after payment"}</span> : null}
                      </div>
                      <div className={classNames("mt-5 grid gap-4 xl:grid-cols-3", isNativeApp ? "gap-2" : "")}>
                        <div className={classNames("border border-white/10 bg-white/5", isNativeApp ? "rounded-[20px] p-3" : "rounded-[24px] p-4")}>
                          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Device and issue</p>
                          <p className={classNames("mt-3 font-semibold text-white", isNativeApp ? "text-sm" : "text-lg")}>{getRepairTitle(selectedRepair)}</p>
                          <p className={classNames("mt-3 text-slate-300", isNativeApp ? "text-xs leading-5" : "text-sm leading-7")}>{selectedRepair.issueDescription}</p>
                          <div className={classNames("mt-4 space-y-2 text-slate-400", isNativeApp ? "text-xs" : "text-sm")}>
                            <p>Type: {selectedRepair.device?.type || "Not set"}</p>
                            <p>Serial: {selectedRepair.device?.serialNumber || "Not set"}</p>
                            <p>Accessories: {selectedRepair.device?.accessories || "Not listed"}</p>
                          </div>
                        </div>
                        <div className={classNames("border border-white/10 bg-white/5", isNativeApp ? "rounded-[20px] p-3" : "rounded-[24px] p-4")}>
                          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Contact details</p>
                          <div className={classNames("mt-3 space-y-3 text-slate-300", isNativeApp ? "text-xs" : "text-sm")}>
                            <p>Customer: {selectedRepair.customerName || selectedRepair.customer?.name || selectedRepair.customer?.email || "Customer"}</p>
                            <p>Primary contact: {selectedRepair.contactNumber || "Not set"}</p>
                            <p>Alternate: {selectedRepair.alternateContact || "Not provided"}</p>
                            <p>Assigned by: {selectedRepair.assignedBy?.name || selectedRepair.assignedBy?.email || "System"}</p>
                          </div>
                        </div>
                        <div className={classNames("border border-white/10 bg-white/5", isNativeApp ? "rounded-[20px] p-3" : "rounded-[24px] p-4")}>
                          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Payment and warranty</p>
                          <div className={classNames("mt-3 space-y-3 text-slate-300", isNativeApp ? "text-xs" : "text-sm")}>
                            <p>Approved amount: {getRepairPaymentLabel(selectedRepair)}</p>
                            <p>Payment status: {selectedRepair.quote?.paymentStatus || "unpaid"}</p>
                            <p>Due by: {selectedRepair.dueAt ? formatRepairDateTime(selectedRepair.dueAt) : "To be confirmed"}</p>
                            <p>Warranty: {selectedRepair.warranty?.expiresAt ? `Until ${formatRepairDateTime(selectedRepair.warranty.expiresAt, { month: "short", day: "numeric", year: "numeric" })}` : "No warranty expiry yet"}</p>
                          </div>
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-3">
                        <button type="button" onClick={() => printRepairReceipt(selectedRepair)} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10">
                          <Printer size={15} />
                          Print receipt
                        </button>
                      </div>
                  </div>
                ) : (
                  <>
                    <div className={classNames("grid gap-4 xl:grid-cols-2 2xl:grid-cols-4", isNativeApp ? "gap-2" : "")}>
                      <DetailMeta label="Request number" value={selectedRepair.requestNumber} icon={ClipboardList} />
                      <DetailMeta label="Repair shop" value="FixHub Isabela, Aurora, Isabela" icon={UserRound} />
                      <DetailMeta label="Branch / service point" value={selectedRepair.branchLabel || humanizePickupMethod(selectedRepair.pickupMethod)} icon={MapPin} />
                      <DetailMeta label="Schedule" value={getRepairScheduleLabel(selectedRepair)} icon={CalendarRange} />
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <StatusBadge status={selectedRepair.status} />
                      <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200">{humanizePickupMethod(selectedRepair.pickupMethod)}</span>
                      <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200">{getRepairWaitingBadge(selectedRepair)}</span>
                      {selectedRepair.dispute?.status === "open" ? <span className="rounded-full border border-rose-400/20 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-100">Dispute open</span> : null}
                      {selectedRepair.claim?.hasOtp || selectedRepair.claim?.otp ? <span className="rounded-full border border-cyan-400/20 bg-cyan-500/10 px-3 py-1.5 text-xs text-cyan-100">Claim code ready</span> : null}
                    </div>
                    {!isAdminDetail ? (
                    <div className="mt-5 grid gap-4 xl:grid-cols-3">
                      <div className="rounded-[24px] border border-white/10 bg-white/5 p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Device and issue</p>
                        <p className="mt-3 text-lg font-semibold text-white">{getRepairTitle(selectedRepair)}</p>
                        <p className="mt-3 text-sm leading-7 text-slate-300">{selectedRepair.issueDescription}</p>
                        <div className="mt-4 space-y-2 text-sm text-slate-400">
                          <p>Type: {selectedRepair.device?.type || "Not set"}</p>
                          <p>Serial: {selectedRepair.device?.serialNumber || "Not set"}</p>
                          <p>Accessories: {selectedRepair.device?.accessories || "Not listed"}</p>
                        </div>
                      </div>
                      <div className="rounded-[24px] border border-white/10 bg-white/5 p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Contact and ownership</p>
                        <div className="mt-3 space-y-3 text-sm text-slate-300">
                          <p>Customer: {selectedRepair.customerName || selectedRepair.customer?.name || selectedRepair.customer?.email || "Customer"}</p>
                          <p>Primary contact: {selectedRepair.contactNumber || "Not set"}</p>
                          <p>Alternate: {selectedRepair.alternateContact || "Not provided"}</p>
                          <p>Assigned by: {selectedRepair.assignedBy?.name || selectedRepair.assignedBy?.email || "System"}</p>
                        </div>
                      </div>
                      <div className="rounded-[24px] border border-white/10 bg-white/5 p-4">
                        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Invoice and warranty</p>
                        <div className="mt-3 space-y-3 text-sm text-slate-300">
                          <p>Approved amount: {getRepairPaymentLabel(selectedRepair)}</p>
                          <p>Payment status: {selectedRepair.quote?.paymentStatus || "unpaid"}</p>
                          <p>SLA window: {selectedRepair.slaHours || 0} hours</p>
                          <p>Due by: {selectedRepair.dueAt ? formatRepairDateTime(selectedRepair.dueAt) : "To be confirmed"}</p>
                          <p>Warranty: {selectedRepair.warranty?.expiresAt ? `Until ${formatRepairDateTime(selectedRepair.warranty.expiresAt, { month: "short", day: "numeric", year: "numeric" })}` : "No warranty expiry yet"}</p>
                        </div>
                      </div>
                    </div>
                    ) : null}
                  </>
                )}
              </SectionCard>
              ) : null}

              {isAdminDetail && showStepPage && sequentialStep === "accept" ? (
                <SectionCard
                  eyebrow="Customer / Unit"
                  title="Who and what unit"
                  description="Customer contact and the exact unit received. Pictures are in More → Pictures / videos."
                >
                  <div className="grid gap-4 xl:grid-cols-2">
                    <div className="rounded-[24px] border border-white/10 bg-white/5 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Customer</p>
                      <div className="mt-3 space-y-3 text-sm text-slate-300">
                        <p>Name: {selectedRepair.customerName || selectedRepair.customer?.name || selectedRepair.customer?.email || "Customer"}</p>
                        <p>Primary contact: {selectedRepair.contactNumber || "Not set"}</p>
                        <p>Alternate: {selectedRepair.alternateContact || "Not provided"}</p>
                        <p>Service method: {humanizePickupMethod(selectedRepair.pickupMethod)}</p>
                        <p>Schedule: {getRepairScheduleLabel(selectedRepair)}</p>
                      </div>
                    </div>
                    <div className="rounded-[24px] border border-white/10 bg-white/5 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">Unit and issue</p>
                      <p className="mt-3 text-lg font-semibold text-white">{getRepairTitle(selectedRepair)}</p>
                      <p className="mt-3 text-sm leading-7 text-slate-300">{selectedRepair.issueDescription}</p>
                      <div className="mt-4 space-y-2 text-sm text-slate-400">
                        <p>Type: {selectedRepair.device?.type || "Not set"}</p>
                        <p>Serial: {selectedRepair.device?.serialNumber || "Not set"}</p>
                        <p>Color: {selectedRepair.device?.color || "Not set"}</p>
                        <p>Accessories: {selectedRepair.device?.accessories || "Not listed"}</p>
                      </div>
                    </div>
                  </div>
                  {selectedRepair.attachments?.reportedIssue?.length ? (
                    <div className="mt-4 flex gap-2 overflow-x-auto">
                      {selectedRepair.attachments.reportedIssue.map((attachment) => attachment.type === "image" ? (
                        <img key={attachment._id || attachment.url} src={resolveMediaUrl(attachment.url)} alt="Customer picture of the problem" loading="lazy" className="h-28 w-28 shrink-0 rounded-2xl object-cover" />
                      ) : (
                        <a key={attachment._id || attachment.url} href={resolveMediaUrl(attachment.url)} target="_blank" rel="noreferrer" className="inline-flex min-h-[44px] shrink-0 items-center rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-white">Open video</a>
                      ))}
                    </div>
                  ) : null}
                  <button type="button" onClick={() => setMoreView("correction")} className="mt-4 min-h-[44px] text-sm font-semibold text-rose-200 underline underline-offset-4">
                    Hindi kaya / Cancel booking
                  </button>
                </SectionCard>
              ) : null}

              {!isCustomerMode && !isAdminDetail ? (
                <SectionCard
                  sectionId="repair-queue-intelligence"
                  eyebrow="Queue intelligence"
                  title={isAdminDetail ? "Needs attention" : isAdminMode ? "Oversight signals for this repair" : "Daily desk signals for this repair"}
                  description={isAdminMode
                    ? "Use these status signals to decide whether this booking needs assignment, intervention, or a faster handoff."
                    : "These signals keep your store focused on the next operational step without mixing in admin-only controls."}
                >
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {(isAdminDetail ? alertSignals : queueSignals).map((signal) => (
                      <div
                        key={signal.label}
                        className={classNames(
                          "rounded-[22px] border p-4",
                          signal.tone === "rose"
                            ? "border-rose-400/20 bg-rose-500/10"
                            : signal.tone === "amber"
                              ? "border-amber-400/20 bg-amber-500/10"
                              : signal.tone === "emerald"
                                ? "border-emerald-400/20 bg-emerald-500/10"
                                : "border-white/10 bg-white/5"
                        )}
                      >
                        <p className="text-xs uppercase tracking-[0.28em] text-slate-400">{signal.label}</p>
                        <p className="mt-3 text-sm font-semibold text-white">{signal.value}</p>
                      </div>
                    ))}
                  </div>
                </SectionCard>
              ) : null}

              <div className="grid gap-6">
                <div className="space-y-6">
                  {isCustomerMode && !isCustomerDetail ? (
                    <SectionCard
                      sectionId="repair-customer-actions"
                      eyebrow="What you can do now"
                      title="Follow the next step without guessing"
                      description="Tap the action you need now, from estimate approval to booking your schedule, messaging the repair desk, claiming your device, or rating the service."
                      className={isNativeApp ? "rounded-[28px] p-4" : ""}
                    >
                      <div className="grid gap-3 md:grid-cols-2">
                        {selectedRepairSuggestedActions.length ? selectedRepairSuggestedActions.map((action) => {
                          const customerCopy = getCustomerActionCopy(action);

                          return (
                            <button
                              key={action.key}
                              type="button"
                              onClick={() => handleSuggestedAction(action.key)}
                              className={classNames(
                                "rounded-[24px] border px-5 py-5 text-left transition",
                                action.tone === "brand" ? "border-brand-400/30 bg-brand-500/10 text-white hover:bg-brand-500/20" : "border-white/10 bg-white/5 text-slate-100 hover:bg-white/10"
                              )}
                            >
                              <p className="text-base font-semibold">{customerCopy.label}</p>
                              {customerCopy.description ? <p className="mt-3 text-sm leading-7 text-slate-300">{customerCopy.description}</p> : null}
                              <p className="mt-4 text-xs uppercase tracking-[0.22em] text-slate-400">
                                {action.tone === "brand" ? "Recommended now" : "Open this step"}
                              </p>
                            </button>
                          );
                        }) : (
                          <div className="rounded-[24px] border border-white/10 bg-white/5 px-5 py-6 text-sm leading-7 text-slate-300">
                            You do not need to do anything right now. If you want an update, you can still message the repair desk anytime.
                          </div>
                        )}
                      </div>
                    </SectionCard>
                  ) : null}

                  {isAdminMode && canManageWorkflowStatus && !selectedIsArchived && showMoreSection("correction") ? (
                    <SectionCard
                      sectionId="repair-workflow-stage"
                      eyebrow="Correction"
                      title="Process correction"
                      description="Pause, resume, or cancel with a reason. Corrections stay in history."
                    >
                      <form
                        className="space-y-4 rounded-[24px] border border-white/10 bg-white/5 p-4"
                        onSubmit={(event) => {
                          event.preventDefault();
                          askConfirm({
                            title: "Apply correction?",
                            summary: <p>Move to {workflowStatusValue}{workflowStatusNote ? ` — ${workflowStatusNote}` : ""}. Finished steps cannot be skipped or undone basta-basta.</p>,
                            confirmLabel: "Confirm",
                            danger: workflowStatusValue === "cancelled",
                            run: () => runAction(
                              "repair-workflow-stage",
                              () => updateRepairStatus(selectedRepair._id, {
                                status: workflowStatusValue,
                                note: workflowStatusNote,
                                reason: workflowStatusNote,
                                summary: workflowStatusNote || selectedRepair.finalSummary,
                                confirmIrreversible: true
                              }),
                              "Process step updated."
                            )
                          });
                        }}
                      >
                        <div>
                          <p className="mb-2 text-sm font-medium text-slate-200">Repair status (tap one)</p>
                          <div className="flex flex-wrap gap-2">
                            {[
                              ["reviewing", "Reviewing / triage"],
                              ["scheduled", "Scheduled"],
                              ["in_progress", "In progress"],
                              ["waiting_parts", "Waiting parts"],
                              ["for_approval", "Submit finished work"],
                              ["cancelled", "Cancel booking"]
                            ].filter(([value]) => allowedTransitionValues.has(value)).map(([value, label]) => {
                              const allowed = true;
                              return (
                              <button
                                key={value}
                                type="button"
                                disabled={!allowed}
                                aria-pressed={workflowStatusValue === value}
                                onClick={() => setWorkflowStatusValue(value)}
                                className={workflowStatusValue === value && allowed
                                  ? "inline-flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white"
                                  : "inline-flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-45"}
                              >
                                {label}
                              </button>
                              );
                            })}
                          </div>
                        </div>
                        <Field label="Reason / summary" helper="Required for cancel, reopen, ready, and other irreversible moves.">
                          <input value={workflowStatusNote} onChange={(event) => setWorkflowStatusNote(event.target.value)} className={inputClassName()} placeholder="Waiting LCD stock, testing after repair" />
                        </Field>
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={busyKey === "repair-workflow-stage" || !allowedTransitionValues.has(workflowStatusValue)}
                            className="inline-flex items-center gap-2 rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {busyKey === "repair-workflow-stage" ? <LoaderCircle size={15} className="animate-spin" /> : <Settings2 size={15} />}
                            Apply step
                          </button>
                        </div>
                      </form>
                    </SectionCard>
                  ) : null}

                  {isAdminMode && showMoreSection("correction") ? (
                    <SectionCard
                      sectionId="repair-admin-controls"
                      eyebrow="Admin controls"
                      title="Admin correction path"
                      description="Corrections use only allowed cancel/reopen transitions with reason and history."
                    >
                      <div className="mb-4 grid gap-3 md:grid-cols-3">
                        <div className="rounded-[22px] border border-white/10 bg-white/5 p-4">
                          <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Customer</p>
                          <p className="mt-3 text-sm font-semibold text-white">{selectedRepair.customerName || selectedRepair.customer?.name || selectedRepair.customer?.email || "Customer"}</p>
                          <p className="mt-2 text-sm text-slate-400">{selectedRepair.contactNumber || "No contact number"}</p>
                        </div>
                        <div className="rounded-[22px] border border-white/10 bg-white/5 p-4">
                          <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Escalation state</p>
                          <p className="mt-3 text-sm font-semibold text-white">{selectedRepair.dispute?.status === "open" ? "Needs intervention" : "No active escalation"}</p>
                          <p className="mt-2 text-sm text-slate-400">{selectedRepair.dispute?.status === "open" ? "Resolve the dispute or add an admin note before the repair moves on." : "Assignment and status tools are ready if the workflow needs intervention."}</p>
                        </div>
                        <div className="rounded-[22px] border border-white/10 bg-white/5 p-4">
                          <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Override impact</p>
                          <p className="mt-3 text-sm font-semibold text-white">Admin-only</p>
                          <p className="mt-2 text-sm text-slate-400">Use hard override only for disputes, corrections, or recovery after a workflow mistake.</p>
                        </div>
                      </div>
                      <div className="grid gap-4 xl:grid-cols-2">

                        <form
                          className="rounded-[24px] border border-white/10 bg-white/5 p-4"
                          onSubmit={(event) => {
                            event.preventDefault();
                            askConfirm({
                              title: "Apply correction?",
                              summary: <p>{statusNote || "Correction"} — old history will not be erased.</p>,
                              confirmLabel: "Confirm",
                              run: () => runAction(
                                "repair-status-override",
                                () => updateRepairStatus(selectedRepair._id, {
                                  status: statusOverrideValue,
                                  note: statusNote,
                                  reason: statusNote,
                                  summary: statusNote,
                                  confirmIrreversible: true
                                }),
                                "Correction saved."
                              )
                            });
                          }}
                        >
                          <p className="text-sm font-semibold text-white">Correction</p>
                          <div className="mt-4 space-y-4">
                            <Field label="Next status">
                              <select value={statusOverrideValue} onChange={(event) => setStatusOverrideValue(event.target.value)} className={inputClassName()}>
                                <option value="">Choose allowed correction</option>
                                {allowedTransitions.map((transition) => (
                                  <option key={transition.status || transition.to} value={transition.status || transition.to}>{transition.label}</option>
                                ))}
                              </select>
                            </Field>
                            <Field label="Reason (required for cancel/reopen)">
                              <textarea value={statusNote} onChange={(event) => setStatusNote(event.target.value)} rows={4} className={inputClassName("min-h-[120px]")} placeholder="Explain the correction. This stays in audit/process history." />
                            </Field>
                            <div className="flex justify-end">
                              <button type="submit" disabled={busyKey === "repair-status-override" || !canOverrideStatus || !allowedTransitionValues.has(statusOverrideValue)} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60">
                                {busyKey === "repair-status-override" ? <LoaderCircle size={15} className="animate-spin" /> : <Settings2 size={15} />}
                                Apply correction
                              </button>
                            </div>
                          </div>
                        </form>
                      </div>
                    </SectionCard>
                  ) : null}


                  {showStepPage && seqIn("quote", "waiting", "payment") && !(isAdminDetail && sequentialStep === "waiting") ? (
                  <SectionCard
                    sectionId="repair-quote"
                    eyebrow="Quote"
                    title={sequentialStep === "payment" ? "Payment" : "Magkano?"}
                    description={canManageQuote ? "Prepare the estimate here after check-up. The customer approves or rejects it before repair starts." : isCustomerMode ? "Check the latest estimate, see the total amount, and approve or reject it here when your decision is needed." : "Review the latest repair estimate and respond if approval is waiting."}
                  >
                    {!canManageQuote ? (
                      <dl className="space-y-1 text-sm text-slate-300">
                        <div className="flex justify-between gap-3"><dt>Labor</dt><dd>{peso(selectedRepair.quote?.laborFee || 0)}</dd></div>
                        <div className="flex justify-between gap-3"><dt>Parts</dt><dd>{peso(selectedRepair.quote?.partsFee || 0)}</dd></div>
                        <div className="flex justify-between gap-3"><dt>Other</dt><dd>{peso(selectedRepair.quote?.otherFee || 0)}</dd></div>
                        <div className="flex justify-between gap-3 border-t border-white/10 pt-2 text-xl font-extrabold text-white"><dt>Total</dt><dd>{peso(selectedRepair.quote?.approvedAmount || selectedRepair.quote?.total || 0)}</dd></div>
                        {selectedRepair.quote?.freeReason ? <p>Free / warranty: {selectedRepair.quote.freeReason}</p> : null}
                        {selectedRepair.quote?.estimatedCompletionAt ? <p className="text-slate-400">Estimated completion: {formatRepairDateTime(selectedRepair.quote.estimatedCompletionAt)}</p> : null}
                      </dl>
                    ) : null}

                    {selectedRepair.quote?.notes ? (
                      <div className="mt-4 rounded-[22px] border border-white/10 bg-white/5 p-4 text-sm leading-7 text-slate-300">
                        {selectedRepair.quote.notes}
                      </div>
                    ) : null}

                    {isAdminMode && !canManageQuote && selectedRepair.quote?.status && selectedRepair.quote.status !== "none" ? (
                      <p className="mt-5 text-sm leading-6 text-slate-300">Quote summary above is final for this step. Corrections need withdraw/reopen with a reason.</p>
                    ) : null}

                    {canManageQuote ? (
                      <form
                        className="mt-5 space-y-4 rounded-[24px] border border-white/10 bg-white/5 p-4"
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (draftQuoteTotal <= 0 && !(quoteFree && freeReason.trim())) {
                            setError("Total is ₱0. Enter an amount, or choose Free / warranty with a reason.");
                            return;
                          }
                          askConfirm({
                            title: "Send quote?",
                            summary: <p>Total {peso(draftQuoteTotal)}{quoteFree ? ` — Free / warranty: ${freeReason.trim()}` : ""}. Once sent, it stays until the customer decides or Admin withdraws with a reason.</p>,
                            confirmLabel: "Send quote",
                            run: () => runAction(
                              "repair-quote-save",
                              () => submitRepairQuote(selectedRepair._id, {
                                laborFee: quoteForm.laborFee,
                                partsFee: quoteForm.partsFee,
                                otherFee: quoteForm.otherFee,
                                estimatedCompletionAt: quoteForm.estimatedCompletionAt,
                                notes: quoteForm.notes,
                                technicianNotes: quoteForm.technicianNotes,
                                ...(quoteFree ? { isFreeQuote: true, freeReason: freeReason.trim() } : {}),
                                confirmIrreversible: true
                              }),
                              "Repair quote sent for customer decision."
                            )
                          });
                        }}
                      >
                        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                          <Field label="Labor fee (₱)">
                            <input type="number" min="0" step="0.01" value={quoteForm.laborFee} onChange={(event) => setQuoteForm((current) => ({ ...current, laborFee: event.target.value }))} className={inputClassName()} />
                          </Field>
                          <Field label="Parts fee (₱)">
                            <input type="number" min="0" step="0.01" value={quoteForm.partsFee} onChange={(event) => setQuoteForm((current) => ({ ...current, partsFee: event.target.value }))} className={inputClassName()} />
                          </Field>
                          <Field label="Other fee (₱)">
                            <input type="number" min="0" step="0.01" value={quoteForm.otherFee} onChange={(event) => setQuoteForm((current) => ({ ...current, otherFee: event.target.value }))} className={inputClassName()} />
                          </Field>
                          <Field label="Total">
                            <div className="rounded-2xl border border-white/10 bg-slate-950/30 px-4 py-3 text-xl font-extrabold text-white">
                              {peso(draftQuoteTotal)}
                            </div>
                          </Field>
                          <Field label="Estimated completion">
                            <input type="datetime-local" value={quoteForm.estimatedCompletionAt} onChange={(event) => setQuoteForm((current) => ({ ...current, estimatedCompletionAt: event.target.value }))} className={inputClassName()} />
                          </Field>
                        </div>
                        <div>
                          <p className="mb-2 text-sm font-medium text-slate-200">Free / warranty?</p>
                          <div className="flex flex-wrap gap-2">
                            <button type="button" aria-pressed={!quoteFree} onClick={() => setQuoteFree(false)} className={!quoteFree ? "min-h-[44px] rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white" : "min-h-[44px] rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white"}>May bayad</button>
                            <button type="button" aria-pressed={quoteFree} onClick={() => { setQuoteFree(true); setQuoteForm((current) => ({ ...current, laborFee: "", partsFee: "", otherFee: "" })); }} className={quoteFree ? "min-h-[44px] rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white" : "min-h-[44px] rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white"}>Free / warranty</button>
                          </div>
                          {quoteFree ? (
                            <Field label="Free / warranty reason (required)">
                              <input value={freeReason} onChange={(event) => setFreeReason(event.target.value)} className={inputClassName("mt-2")} placeholder="Under warranty, goodwill, back job" />
                            </Field>
                          ) : draftQuoteTotal <= 0 ? (
                            <p className="mt-2 text-sm text-amber-100">Total ₱0 is blocked. Enter an amount or choose Free / warranty.</p>
                          ) : null}
                        </div>
                        <CollapsiblePanel title="More options" description="Quote note for the customer (optional).">
                          <Field label="Quote note (optional)">
                            <textarea value={quoteForm.notes} onChange={(event) => setQuoteForm((current) => ({ ...current, notes: event.target.value }))} rows={3} className={inputClassName("min-h-[100px]")} placeholder="Explain labor scope, expected replacement parts, and what the customer should approve." />
                          </Field>
                        </CollapsiblePanel>
                        <div className="flex justify-end">
                          <button id="sequential-main-action" type="submit" aria-hidden={oneStepDetail} tabIndex={oneStepDetail ? -1 : undefined} disabled={busyKey === "repair-quote-save" || (draftQuoteTotal <= 0 && !(quoteFree && freeReason.trim()))} className={oneStepDetail ? "hidden" : "inline-flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"}>
                            {busyKey === "repair-quote-save" ? <LoaderCircle size={15} className="animate-spin" /> : <CreditCard size={15} />}
                            Send quote
                          </button>
                        </div>
                      </form>
                    ) : null}

                    {canCustomerRespondQuote ? (
                      <div className="mt-5 rounded-[26px] border border-brand-400/20 bg-brand-500/10 p-5">
                        <p className="text-base font-semibold text-white">Your approval is needed</p>
                        <p className="mt-2 text-sm leading-7 text-slate-200">Review the estimate below, then approve it so the repair can continue or reject it if you want the repair desk to revise the quote.</p>
                        <Field label="Note" helper="Required if rejecting, so Admin knows what to revise. Optional if approving.">
                          <textarea value={quoteResponseNote} onChange={(event) => setQuoteResponseNote(event.target.value)} rows={4} className={inputClassName("min-h-[120px] mt-3")} placeholder="Approved, please continue with the repair. / Please revise the quote first." />
                        </Field>
                        {!oneStepDetail ? (
                          <button
                            type="button"
                            disabled={busyKey === "repair-quote-approve"}
                            onClick={() => askConfirm({
                              title: `Approve ${peso(selectedRepair.quote?.approvedAmount || selectedRepair.quote?.total || 0)}?`,
                              summary: <p>Decision is final after submit and cannot be changed in place.</p>,
                              confirmLabel: "Approve",
                              run: () => runAction("repair-quote-approve", () => respondRepairQuote(selectedRepair._id, { decision: "approve", note: quoteResponseNote, confirmIrreversible: true }), "Repair quote approved.")
                            })}
                            className="mt-4 inline-flex min-h-[56px] items-center gap-2 rounded-full bg-brand-500 px-6 py-3 text-base font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {busyKey === "repair-quote-approve" ? <LoaderCircle size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                            Approve {peso(selectedRepair.quote?.approvedAmount || selectedRepair.quote?.total || 0)}
                          </button>
                        ) : null}
                        <div className="mt-2">
                          <button
                            type="button"
                            disabled={busyKey === "repair-quote-reject" || !quoteResponseNote.trim()}
                            onClick={() => askConfirm({
                              title: "Reject quote?",
                              summary: <p>Reason: {quoteResponseNote.trim()}. Decision is final after submit.</p>,
                              confirmLabel: "Reject",
                              danger: true,
                              run: () => runAction("repair-quote-reject", () => respondRepairQuote(selectedRepair._id, { decision: "reject", note: quoteResponseNote, confirmIrreversible: true }), "Repair quote rejected.")
                            })}
                            className="min-h-[44px] text-sm font-semibold text-rose-200 underline underline-offset-4 disabled:opacity-50"
                          >
                            Reject quote
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {selectedRepair.status === "ready_for_pickup" || paymentSettled ? (
                    <div className="mt-5 rounded-[26px] border border-white/10 bg-slate-950/30 p-5" aria-label="Payment and pickup">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Payment / pickup</p>
                          <h3 className="mt-1 font-extrabold text-white">{paymentSettled ? "Payment settled" : "Payment step"}</h3>
                          <p className="mt-1 text-sm leading-6 text-slate-300">
                            Amount due {peso(selectedRepair.quote?.approvedAmount || selectedRepair.quote?.total || 0)} - Status {selectedRepair.quote?.paymentStatus || "unpaid"}
                            {selectedRepair.quote?.paymentMethod ? ` - ${selectedRepair.quote.paymentMethod}` : ""}. Claim code appears after paid/waived.
                          </p>
                        </div>
                        <span className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-full border border-amber-300/30 bg-amber-400/10 px-4 py-2 text-sm font-bold text-amber-100">
                          {paymentSettled ? "Settled" : "Current step"}
                        </span>
                      </div>
                      {isAdminMode && selectedRepair.status === "ready_for_pickup" && !paymentSettled ? (
                        <form
                          className="mt-4 space-y-4"
                          onSubmit={(event) => {
                            event.preventDefault();
                            askConfirm({
                              title: "Save payment?",
                              summary: <p>{peso(selectedRepair.quote?.approvedAmount || selectedRepair.quote?.total || 0)} will be marked {finalizeForm.paymentStatus}. Paid/waived cannot be undone in place.</p>,
                              confirmLabel: "Confirm",
                              run: () => runAction(
                                "repair-payment",
                                () => finalizeRepairRequest(selectedRepair._id, {
                                  paymentStatus: finalizeForm.paymentStatus,
                                  paymentMethod: finalizeForm.paymentMethod,
                                  paymentReference: finalizeForm.paymentReference,
                                  reason: paymentReason,
                                  confirmIrreversible: true
                                }),
                                "Payment updated."
                              )
                            });
                          }}
                        >
                          <div className="grid gap-3 md:grid-cols-3">
                            <Field label="Payment status">
                              <select value={finalizeForm.paymentStatus} onChange={(event) => setFinalizeForm((current) => ({ ...current, paymentStatus: event.target.value }))} className={inputClassName()}>
                                {paymentStatusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                              </select>
                            </Field>
                            <Field label="Payment method">
                              <select value={finalizeForm.paymentMethod} onChange={(event) => setFinalizeForm((current) => ({ ...current, paymentMethod: event.target.value }))} className={inputClassName()}>
                                {paymentMethodOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                              </select>
                            </Field>
                            <Field label="Payment reference">
                              <input value={finalizeForm.paymentReference} onChange={(event) => setFinalizeForm((current) => ({ ...current, paymentReference: event.target.value }))} className={inputClassName()} placeholder="Required for non-cash" />
                            </Field>
                          </div>
                          <Field label="Reason" helper="Required for waived payment or moving pending back to unpaid.">
                            <input value={paymentReason} onChange={(event) => setPaymentReason(event.target.value)} className={inputClassName()} placeholder="Waiver reason or correction note" />
                          </Field>
                          <div className="flex justify-end">
                            <button id="sequential-main-action" type="submit" aria-hidden={oneStepDetail} tabIndex={oneStepDetail ? -1 : undefined} disabled={busyKey === "repair-payment"} className={oneStepDetail ? "hidden" : "inline-flex min-h-[52px] items-center gap-2 whitespace-nowrap rounded-full bg-emerald-500 px-5 py-3 text-sm font-bold text-white disabled:opacity-60"}>
                              {busyKey === "repair-payment" ? <LoaderCircle size={15} className="animate-spin" /> : <CreditCard size={15} />}
                              Save payment
                            </button>
                          </div>
                        </form>
                      ) : isCustomerMode ? (
                        <p className="mt-3 text-sm leading-6 text-slate-300">FixHub marks payment paid/waived at pickup; your claim code appears after settlement.</p>
                      ) : null}
                    </div>
                    ) : null}
                  </SectionCard>
                  ) : null}

                  {((showStepPage && sequentialStep === "schedule") || (isAdminMode && showMoreSection("slots")) || (!oneStepDetail && seqIn("schedule", "start"))) && (isAdminMode || isCustomerMode) ? (
                    <SectionCard
                      sectionId="repair-schedule"
                      eyebrow="Schedule"
                      title="Kailan gagawin?"
                      description={isCustomerMode ? "Once the estimate is approved, choose the available repair time that works best for you." : "The shop can offer, block, edit, or cancel time slots. Overlap protection is enforced on the server, and customers can book the exact slot that matches the approved repair flow."}
                    >
                      {!canManageSlots && !(isCustomerMode && selectedRepair.status === "approved" && availableSlots.length) && selectedRepair.scheduledAt ? (
                        <p className="text-sm leading-6 text-slate-300">Booked time: <strong className="text-white">{formatRepairDateTime(selectedRepair.scheduledAt)}</strong>. Changes need Admin with a reason.</p>
                      ) : null}
                      {canManageSlots && !isAdminDetail ? (
                        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                          <div className="rounded-[22px] border border-emerald-400/20 bg-emerald-500/10 p-4">
                            <p className="text-xs uppercase tracking-[0.28em] text-emerald-100/80">Available</p>
                            <p className="mt-3 text-2xl font-semibold text-white">{slotStatusSummary.available}</p>
                            <p className="mt-2 text-sm text-emerald-50/90">Open slots customers can still book.</p>
                          </div>
                          <div className="rounded-[22px] border border-brand-400/20 bg-brand-500/10 p-4">
                            <p className="text-xs uppercase tracking-[0.28em] text-brand-100/80">Booked</p>
                            <p className="mt-3 text-2xl font-semibold text-white">{slotStatusSummary.booked}</p>
                            <p className="mt-2 text-sm text-brand-50/90">Customer-selected slots already tied to this repair.</p>
                          </div>
                          <div className="rounded-[22px] border border-amber-400/20 bg-amber-500/10 p-4">
                            <p className="text-xs uppercase tracking-[0.28em] text-amber-100/80">Blocked</p>
                            <p className="mt-3 text-2xl font-semibold text-white">{slotStatusSummary.unavailable}</p>
                            <p className="mt-2 text-sm text-amber-50/90">Unavailable windows.</p>
                          </div>
                          <div className="rounded-[22px] border border-white/10 bg-white/5 p-4">
                            <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Cancelled</p>
                            <p className="mt-3 text-2xl font-semibold text-white">{slotStatusSummary.cancelled}</p>
                            <p className="mt-2 text-sm text-slate-400">Inactive slots kept only for audit history.</p>
                          </div>
                        </div>
                      ) : null}

                      {canManageSlots && !isAdminDetail ? (
                        <div className="mt-4 rounded-[22px] border border-cyan-400/20 bg-cyan-500/10 p-4 text-sm leading-7 text-cyan-100">
                          Overlap protection is active. Conflicting slots and duplicate scheduled times are blocked automatically, so use unavailable slots when the desk is off-site, closed, or fully booked.
                        </div>
                      ) : null}

                      {canManageSlots && (sequentialStep === "schedule" || moreView === "slots" || !oneStepDetail) ? (
                        <form
                          className="mt-5 space-y-4"
                          onSubmit={(event) => {
                            event.preventDefault();
                            if (!scheduleForm.scheduledAt || scheduleIsPast) {
                              setError("Pick a future date and time. Past schedule is blocked.");
                              return;
                            }
                            askConfirm({
                              title: "Confirm schedule?",
                              summary: <p>{formatRepairDateTime(scheduleForm.scheduledAt)}. Start repair opens only after this schedule is confirmed; changes need Admin with a reason.</p>,
                              confirmLabel: "Confirm schedule",
                              run: () => runAction(
                                "repair-schedule",
                                () => updateRepairSchedule(selectedRepair._id, { ...scheduleForm, reason: scheduleForm.scheduleNotes, confirmIrreversible: true }),
                                "Repair schedule updated."
                              )
                            });
                          }}
                        >
                          <div className="grid gap-4 md:grid-cols-2">
                            <Field label="Confirmed schedule" helper={scheduleIsPast ? "Past time — pick a future date and time." : undefined}>
                              <input type="datetime-local" min={toDateTimeInputValue(new Date())} value={scheduleForm.scheduledAt} onChange={(event) => setScheduleForm((current) => ({ ...current, scheduledAt: event.target.value }))} className={inputClassName()} />
                            </Field>
                            <Field label="Schedule note (optional)">
                              <input value={scheduleForm.scheduleNotes} onChange={(event) => setScheduleForm((current) => ({ ...current, scheduleNotes: event.target.value }))} className={inputClassName()} placeholder="Arrival window, branch desk note, pickup reminder" />
                            </Field>
                          </div>
                          <div className="flex justify-end">
                            <button
                              id="sequential-main-action"
                              type="submit"
                              aria-hidden={oneStepDetail && !moreView}
                              tabIndex={oneStepDetail && !moreView ? -1 : undefined}
                              disabled={busyKey === "repair-schedule" || !scheduleForm.scheduledAt || scheduleIsPast}
                              className={oneStepDetail && !moreView ? "hidden" : "inline-flex min-h-[48px] items-center gap-2 rounded-full bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"}
                            >
                              {busyKey === "repair-schedule" ? <LoaderCircle size={15} className="animate-spin" /> : <CalendarRange size={15} />}
                              Confirm schedule
                            </button>
                          </div>
                        </form>
                      ) : null}

                      {(canManageSlots && (sequentialStep === "schedule" || moreView === "slots" || !oneStepDetail)) || isCustomerMode ? (
                      <>
                      {canManageSlots ? (
                        <form
                          className="mt-5 space-y-4 rounded-[24px] border border-white/10 bg-white/5 p-4"
                          onSubmit={async (event) => {
                            event.preventDefault();
                            const result = await runAction(
                              "repair-slot-add",
                              () => addRepairSlot(selectedRepair._id, slotForm),
                              slotForm.status === "unavailable" ? "Unavailable time saved." : "Repair slot added."
                            );
                            if (result?.repairRequest) {
                              setSlotForm(initialSlotForm);
                            }
                          }}
                        >
                          <p className="text-sm font-semibold text-white">Offer a slot or block availability</p>
                          <div className="flex flex-wrap gap-2">
                            {selectedRepair?.preferredScheduleAt ? (
                              <button
                                type="button"
                                onClick={() => applySlotPreset("preferred")}
                                className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/10"
                              >
                                Use customer preferred time
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => applySlotPreset("block-next-hour")}
                              className="rounded-full border border-amber-400/20 bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-100 transition hover:bg-amber-500/20"
                            >
                              Block next hour
                            </button>
                          </div>
                          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                            <Field label="Slot label">
                              <input value={slotForm.label} onChange={(event) => setSlotForm((current) => ({ ...current, label: event.target.value }))} className={inputClassName()} placeholder="Morning slot, Desk A, Home pickup" />
                            </Field>
                            <Field label="Start">
                              <input type="datetime-local" min={toDateTimeInputValue(new Date())} value={slotForm.startAt} onChange={(event) => setSlotForm((current) => ({ ...current, startAt: event.target.value }))} className={inputClassName()} />
                            </Field>
                            <Field label="End">
                              <input type="datetime-local" value={slotForm.endAt} onChange={(event) => setSlotForm((current) => ({ ...current, endAt: event.target.value }))} className={inputClassName()} />
                            </Field>
                            <Field label="Slot type">
                              <select value={slotForm.status} onChange={(event) => setSlotForm((current) => ({ ...current, status: event.target.value }))} className={inputClassName()}>
                                <option value="available">Available</option>
                                <option value="unavailable">Unavailable / blocked</option>
                              </select>
                            </Field>
                            <Field label="Note">
                              <input value={slotForm.note} onChange={(event) => setSlotForm((current) => ({ ...current, note: event.target.value }))} className={inputClassName()} placeholder="Lunch break, off-site visit, priority window" />
                            </Field>
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={busyKey === "repair-slot-add"}
                              className="inline-flex items-center gap-2 rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {busyKey === "repair-slot-add" ? <LoaderCircle size={15} className="animate-spin" /> : <Plus size={15} />}
                              Add slot
                            </button>
                          </div>
                        </form>
                      ) : null}

                      <div className="mt-5 space-y-3">
                        {(selectedRepair.availableSlots || []).length ? (
                          selectedRepair.availableSlots.map((slot) => {
                            const isAvailable = slot.status === "available";
                            const isSelected = selectedSlotId === slot._id;
                            const isEditing = editingSlotId === slot._id;
                            const slotDraft = slotDrafts[slot._id] || {
                              label: slot.label || "",
                              startAt: toDateTimeInputValue(slot.startAt),
                              endAt: toDateTimeInputValue(slot.endAt),
                              note: slot.note || ""
                            };

                            return (
                              <div
                                key={slot._id}
                                className={classNames(
                                  "rounded-[22px] border p-4 transition",
                                  isSelected ? "border-brand-400/40 bg-brand-500/10" : "border-white/10 bg-white/5"
                                )}
                              >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="space-y-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="text-sm font-semibold text-white">{slot.label || "Repair slot"}</p>
                                      <span className={classNames(
                                        "rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.2em]",
                                        slot.status === "available"
                                          ? "bg-emerald-500/10 text-emerald-100"
                                          : slot.status === "unavailable"
                                            ? "bg-amber-500/10 text-amber-100"
                                            : slot.status === "booked"
                                              ? "bg-brand-500/10 text-brand-100"
                                              : "bg-white/10 text-slate-300"
                                      )}>
                                        {slot.status}
                                      </span>
                                    </div>
                                    <p className="text-sm text-slate-300">{formatRepairDateTime(slot.startAt)}{slot.endAt ? ` - ${formatRepairDateTime(slot.endAt)}` : ""}</p>
                                    <p className="text-xs text-slate-500">Created by {slot.createdBy?.name || slot.createdBy?.email || "System"}</p>
                                    {slot.bookedBy ? <p className="text-xs text-slate-500">Booked by {slot.bookedBy?.name || slot.bookedBy?.email || "Customer"}</p> : null}
                                    {slot.note ? <p className="text-xs leading-6 text-slate-400">{slot.note}</p> : null}
                                  </div>
                                  {isCustomerMode && isAvailable ? (
                                    <input type="radio" name="repair-slot" checked={isSelected} onChange={() => setSelectedSlotId(slot._id)} className="mt-1 h-4 w-4 accent-brand-500" />
                                  ) : null}
                                </div>

                                {canManageSlots ? (
                                  <div className="mt-4 space-y-4">
                                    {isEditing ? (
                                      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                                        <Field label="Label">
                                          <input value={slotDraft.label} onChange={(event) => updateSlotDraft(slot._id, "label", event.target.value)} className={inputClassName()} />
                                        </Field>
                                        <Field label="Start">
                                          <input type="datetime-local" min={toDateTimeInputValue(new Date())} value={slotDraft.startAt} onChange={(event) => updateSlotDraft(slot._id, "startAt", event.target.value)} className={inputClassName()} />
                                        </Field>
                                        <Field label="End">
                                          <input type="datetime-local" value={slotDraft.endAt} onChange={(event) => updateSlotDraft(slot._id, "endAt", event.target.value)} className={inputClassName()} />
                                        </Field>
                                        <Field label="Note">
                                          <input value={slotDraft.note} onChange={(event) => updateSlotDraft(slot._id, "note", event.target.value)} className={inputClassName()} />
                                        </Field>
                                      </div>
                                    ) : null}
                                    <div className="flex flex-wrap justify-end gap-2">
                                      {isEditing ? (
                                        <>
                                          <button
                                            type="button"
                                            disabled={busyKey === `repair-slot-save-${slot._id}`}
                                            onClick={() => runAction(`repair-slot-save-${slot._id}`, () => updateRepairSlot(selectedRepair._id, slot._id, { action: "update", ...slotDraft }), "Repair slot updated.").then((result) => { if (result?.repairRequest) setEditingSlotId(""); })}
                                            className="inline-flex items-center gap-2 rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
                                          >
                                            {busyKey === `repair-slot-save-${slot._id}` ? <LoaderCircle size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                                            Save slot
                                          </button>
                                          <button type="button" onClick={() => setEditingSlotId("")} className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10">
                                            Cancel edit
                                          </button>
                                        </>
                                      ) : (
                                        <button type="button" onClick={() => setEditingSlotId(slot._id)} className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10">
                                          {slot.status === "booked" ? "Reschedule slot" : "Edit slot"}
                                        </button>
                                      )}
                                      {slot.status === "available" || slot.status === "unavailable" ? (
                                        <button
                                          type="button"
                                          disabled={busyKey === `repair-slot-toggle-${slot._id}`}
                                          onClick={() => runAction(`repair-slot-toggle-${slot._id}`, () => updateRepairSlot(selectedRepair._id, slot._id, { action: slot.status === "available" ? "mark_unavailable" : "mark_available", note: slot.note }), slot.status === "available" ? "Slot marked unavailable." : "Slot reopened.")}
                                          className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
                                        >
                                          {slot.status === "available" ? "Mark unavailable" : "Reopen slot"}
                                        </button>
                                      ) : slot.status === "booked" ? (
                                        <span className="rounded-full border border-brand-400/20 bg-brand-500/10 px-4 py-2 text-sm font-semibold text-brand-100">
                                          Booked by customer
                                        </span>
                                      ) : (
                                        <span className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-300">
                                          Cancelled slot
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        disabled={busyKey === `repair-slot-cancel-${slot._id}`}
                                        onClick={() => runAction(`repair-slot-cancel-${slot._id}`, () => updateRepairSlot(selectedRepair._id, slot._id, { action: "cancel", note: slot.note }), "Repair slot cancelled.").then((result) => { if (result?.repairRequest) setEditingSlotId(""); })}
                                        className="rounded-full border border-rose-400/20 bg-rose-500/10 px-4 py-2 text-sm font-semibold text-rose-100 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                                      >
                                        Cancel slot
                                      </button>
                                    </div>
                                  </div>
                                ) : null}
                              </div>
                            );
                          })
                        ) : (
                          <div className="rounded-[22px] border border-dashed border-white/10 px-4 py-8 text-center text-sm text-slate-400">
                            No repair slots have been offered yet.
                          </div>
                        )}
                      </div>
                      </>
                      ) : null}

                      {isCustomerMode && showStepPage && availableSlots.length ? (
                        <div className="mt-5 rounded-[26px] border border-brand-400/20 bg-brand-500/10 p-5">
                          <p className="text-base font-semibold text-white">Book your repair schedule</p>
                          <p className="mt-2 text-sm leading-7 text-slate-200">Pick one of the available time slots above, then confirm it here so the repair desk can reserve your visit.</p>
                          <Field label="Optional booking note" helper="Use this for arrival reminders or a contact preference before your appointment.">
                            <textarea value={slotBookingNote} onChange={(event) => setSlotBookingNote(event.target.value)} rows={4} className={inputClassName("min-h-[120px]")} placeholder="Please text me 30 minutes before pickup." />
                          </Field>
                          <div className="mt-4 flex justify-end">
                            <button
                              type="button"
                              id="sequential-main-action"
                              aria-hidden={oneStepDetail}
                              tabIndex={oneStepDetail ? -1 : undefined}
                              disabled={busyKey === "repair-slot-book" || !selectedSlotId || selectedRepair.status !== "approved"}
                              onClick={() => {
                                const slot = availableSlots.find((item) => item._id === selectedSlotId);
                                askConfirm({
                                  title: "Book this time?",
                                  summary: <p>{slot ? formatRepairDateTime(slot.startAt) : ""}. Changes to the booked time need Admin with a reason.</p>,
                                  confirmLabel: "Confirm",
                                  run: () => runAction("repair-slot-book", () => bookRepairSlot(selectedRepair._id, selectedSlotId, { note: slotBookingNote, confirmIrreversible: true }), "Repair slot booked.")
                                });
                              }}
                              className={oneStepDetail ? "hidden" : "inline-flex min-h-[56px] items-center gap-2 rounded-full bg-brand-500 px-6 py-3 text-base font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"}
                            >
                              {busyKey === "repair-slot-book" ? <LoaderCircle size={15} className="animate-spin" /> : <CalendarRange size={15} />}
                              Book this time
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </SectionCard>
                  ) : null}

                  {visibleUploadGroups.length && (isSellerMode || (isAdminDetail && showStepPage && seqIn("diagnosis", "finish", "submit")) || (isCustomerMode && showMoreSection("media"))) ? (
                    <SectionCard
                      sectionId="repair-uploads"
                      eyebrow="Uploads"
                      title={isCustomerMode ? "Add more photos or videos" : detailTab === "warranty" ? "After-repair and release proof" : "Diagnosis proof uploads"}
                      description={isCustomerMode ? "Use this only when you want to send extra issue photos or videos to help the repair desk." : "Add fresh media during diagnosis, before or after work, or completion so the repair record stays easy to verify."}
                    >
                      {isCustomerMode ? (
                          <div className="space-y-4">
                            {visibleUploadGroups.map((group) => (
                              <AttachmentUploadCard
                                key={group.key}
                                title={group.label}
                                category={group.uploadCategory}
                                disabled={!selectedRepair?._id || uploadLocked(group.uploadCategory)}
                                busy={busyKey === `upload-${group.uploadCategory}`}
                                helper={uploadLocked(group.uploadCategory)
                                  ? "Earlier media stays viewable in the media record; use chat for corrections."
                                  : group.uploadCategory === "reported_issue"
                                    ? "Use this for additional damage photos, issue videos, or customer follow-up proof."
                                    : group.uploadCategory === "before_repair"
                                      ? "Capture the device state before work begins."
                                      : group.uploadCategory === "diagnosis"
                                        ? "Upload technician findings, board photos, or test evidence."
                                        : group.uploadCategory === "after_repair"
                                          ? "Show the repaired device after the fix is finished."
                                          : "Use this for final receipts, release photos, or pickup proof."
                                }
                                onUpload={(files) => handleAttachmentUpload(group.uploadCategory, files)}
                              />
                            ))}
                          </div>
                      ) : (
                        <>
                        <div className="space-y-4">
                          {visibleUploadGroups.map((group) => (
                            <AttachmentUploadCard
                              key={group.key}
                              title={group.label}
                              category={group.uploadCategory}
                              disabled={!selectedRepair?._id || uploadLocked(group.uploadCategory)}
                              busy={busyKey === `upload-${group.uploadCategory}`}
                              helper={uploadLocked(group.uploadCategory)
                                ? "Earlier media stays viewable in the media record; use chat for corrections."
                                : group.uploadCategory === "reported_issue"
                                  ? "Use this for additional damage photos, issue videos, or customer follow-up proof."
                                  : group.uploadCategory === "before_repair"
                                    ? "Capture the device state before work begins."
                                    : group.uploadCategory === "diagnosis"
                                      ? "Upload technician findings, board photos, or test evidence."
                                      : group.uploadCategory === "after_repair"
                                        ? "Show the repaired device after the fix is finished."
                                        : "Use this for final receipts, release photos, or pickup proof."
                              }
                              onUpload={(files) => handleAttachmentUpload(group.uploadCategory, files)}
                            />
                          ))}
                        </div>
                        </>
                      )}
                    </SectionCard>
                  ) : null}

                  {(canManageCompletion || isAdminMode) && ((showStepPage && seqIn("diagnosis", "finish", "submit")) || (isAdminMode && showMoreSection("diagnosis"))) ? (
                    <SectionCard sectionId="repair-completion" eyebrow={(moreView === "diagnosis" || sequentialStep === "diagnosis") ? "Diagnosis" : (moreView !== "diagnosis" && sequentialStep === "submit") ? "Submit" : "Finish"} title={(moreView === "diagnosis" || sequentialStep === "diagnosis") ? "Ano nakita mo?" : (moreView !== "diagnosis" && sequentialStep === "submit") ? "Submit finished work" : "Finish repair"} description={(moreView === "diagnosis" || sequentialStep === "diagnosis") ? "Save the diagnosis first. Quote stays hidden until diagnosis is saved." : (moreView !== "diagnosis" && sequentialStep === "submit") ? "Confirm the finished-work summary. Admin approval is next; payment and claim stay hidden." : "Record final summary, parts, and proof. Submit opens after the finish summary is saved."}>
                      {!canManageCompletion ? (
                        <p className="mb-4 text-sm leading-6 text-slate-300">Findings summary for this step. Corrections need Admin reopen with a reason.</p>
                      ) : null}
                      <form
                        className="space-y-4"
                        onSubmit={(event) => {
                          event.preventDefault();
                          if ((moreView === "diagnosis" || sequentialStep === "diagnosis") && diagnosisChanged && !diagnosisEditReason.trim()) {
                            setError("Diagnosis was already saved. Add a reason for editing it.");
                            return;
                          }
                          const payload = (moreView === "diagnosis" || sequentialStep === "diagnosis")
                            ? { technicianNotes: finalizeForm.technicianNotes, ...(diagnosisChanged ? { diagnosisEditReason: diagnosisEditReason.trim() } : {}) }
                            : (moreView !== "diagnosis" && sequentialStep === "submit")
                              ? {
                                  technicianNotes: finalizeForm.technicianNotes,
                                  finalSummary: finalizeForm.finalSummary,
                                  summary: finalizeForm.finalSummary,
                                  status: "for_approval",
                                  partsUsed: processLocks.parts ? undefined : finalizeForm.partsUsed,
                                  confirmIrreversible: true
                                }
                              : {
                                  technicianNotes: finalizeForm.technicianNotes,
                                  finalSummary: finalizeForm.finalSummary,
                                  summary: finalizeForm.finalSummary,
                                  partsUsed: processLocks.parts ? undefined : finalizeForm.partsUsed
                                };
                          const doneMessage = (moreView === "diagnosis" || sequentialStep === "diagnosis") ? "Diagnosis saved. Magkano? is next." : (moreView !== "diagnosis" && sequentialStep === "submit") ? "Submitted. Admin approval is next." : "Finish summary saved. Submit is next.";
                          if ((moreView !== "diagnosis" && sequentialStep === "submit")) {
                            askConfirm({
                              title: "Submit finished work?",
                              summary: <p>Finished work locks until Admin approves or sends it back with a reason. Payment and claim come after approval.</p>,
                              confirmLabel: "Submit",
                              run: () => runAction("repair-finalize", () => finalizeRepairRequest(selectedRepair._id, payload), doneMessage)
                            });
                            return;
                          }
                          runAction("repair-finalize", () => finalizeRepairRequest(selectedRepair._id, payload), doneMessage);
                        }}
                      >
                        <Field label="Technician notes">
                          <textarea disabled={!canManageCompletion} value={finalizeForm.technicianNotes} onChange={(event) => setFinalizeForm((current) => ({ ...current, technicianNotes: event.target.value }))} rows={3} className={inputClassName("min-h-[84px]")} placeholder="Board issue isolated, battery replaced, hinge alignment checked." />
                        </Field>
                        {(moreView === "diagnosis" || sequentialStep === "diagnosis") && diagnosisChanged ? (
                          <Field label="Reason for editing saved diagnosis (required)">
                            <input value={diagnosisEditReason} onChange={(event) => setDiagnosisEditReason(event.target.value)} className={inputClassName()} placeholder="Correction after re-check, added finding" />
                          </Field>
                        ) : null}
                        {(moreView !== "diagnosis" && seqIn("finish", "submit")) ? (
                        <Field label="Final repair summary">
                          <textarea disabled={!canManageCompletion} value={finalizeForm.finalSummary} onChange={(event) => setFinalizeForm((current) => ({ ...current, finalSummary: event.target.value }))} rows={3} className={inputClassName("min-h-[84px]")} placeholder="Summarize the diagnosis, parts replaced, tests performed, and customer-facing outcome." />
                        </Field>
                        ) : null}
                        {false ? (
                        <Field label="Next state after save">
                          <div className="flex flex-wrap gap-2">
                            {[["keep", "Keep current step"], ...(["in_progress", "waiting_parts"].includes(selectedRepair.status) ? [["ready_for_pickup", "Ready for pickup"]] : [])].map(([value, label]) => (
                              <button
                                key={value}
                                type="button"
                                disabled={!canManageCompletion || (value === "ready_for_pickup" && !["in_progress", "waiting_parts"].includes(selectedRepair.status))}
                                aria-pressed={finalizeForm.status === value}
                                onClick={() => setFinalizeForm((current) => ({ ...current, status: value }))}
                                className={finalizeForm.status === value
                                  ? "min-h-[44px] rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white"
                                  : "min-h-[44px] rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10"}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </Field>
                        ) : null}
                        {(moreView !== "diagnosis" && seqIn("finish", "submit")) && !processLocks.parts ? (
                        <div>
                          <p className="text-xs uppercase tracking-[0.28em] text-slate-400">Parts and inventory links</p>
                          <fieldset disabled={!canManageCompletion} className="m-0 mt-3 min-w-0 border-0 p-0">
                            <PartEditor value={finalizeForm.partsUsed} onChange={(nextParts) => setFinalizeForm((current) => ({ ...current, partsUsed: nextParts }))} productOptions={catalogProducts} />
                          </fieldset>
                        </div>
                        ) : (moreView !== "diagnosis" && seqIn("finish", "submit")) && (selectedRepair.partsUsed || []).length ? (
                          <p className="text-sm text-slate-300">Parts used: {(selectedRepair.partsUsed || []).map((part) => `${part.name} x${part.quantity}`).join(", ")}</p>
                        ) : null}
                        {(moreView !== "diagnosis" && sequentialStep === "finish") ? (
                          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
                            <span className="flex-1 text-sm leading-6 text-slate-200">{selectedRepair.status === "waiting_parts" ? "Parts arrived na ba?" : "Kulang pa ng parts?"}</span>
                            <button
                              type="button"
                              disabled={busyKey === "repair-waiting-parts"}
                              onClick={() => askConfirm({
                                title: selectedRepair.status === "waiting_parts" ? "Resume repair?" : "Waiting for parts?",
                                summary: <p>{selectedRepair.status === "waiting_parts" ? "Repair resumes now." : "Repair pauses until parts arrive."}</p>,
                                confirmLabel: "Confirm",
                                run: () => runAction("repair-waiting-parts", () => updateRepairStatus(selectedRepair._id, {
                                  status: selectedRepair.status === "waiting_parts" ? "in_progress" : "waiting_parts",
                                  note: selectedRepair.status === "waiting_parts" ? "Parts arrived; repair resumed." : "Waiting for parts.",
                                  summary: selectedRepair.status === "waiting_parts" ? "Parts arrived; repair resumed." : "Waiting for parts before finish.",
                                  confirmIrreversible: true
                                }), selectedRepair.status === "waiting_parts" ? "Repair resumed." : "Waiting for parts.")
                              })}
                              className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                            >
                              {selectedRepair.status === "waiting_parts" ? "Resume repair" : "Waiting for parts"}
                            </button>
                          </div>
                        ) : null}
                        {canManageCompletion && !((moreView !== "diagnosis" && sequentialStep === "submit") && selectedRepair.assignment?.assigneeType === "technician" && selectedRepair.assignment?.responseStatus === "accepted") ? (
                        <div className="flex justify-end">
                          <button
                            id="sequential-main-action"
                            type="submit"
                            aria-hidden={oneStepDetail && !moreView}
                            tabIndex={oneStepDetail && !moreView ? -1 : undefined}
                            disabled={busyKey === "repair-finalize" || ((moreView === "diagnosis" || sequentialStep === "diagnosis") && (!finalizeForm.technicianNotes.trim() || (diagnosisChanged && !diagnosisEditReason.trim()))) || ((moreView !== "diagnosis" && sequentialStep === "finish") && !finalizeForm.finalSummary.trim()) || ((moreView !== "diagnosis" && sequentialStep === "submit") && !finalizeForm.finalSummary.trim())}
                            className={oneStepDetail && !moreView ? "hidden" : "inline-flex min-h-[48px] items-center gap-2 rounded-full bg-brand-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"}
                          >
                            {busyKey === "repair-finalize" ? <LoaderCircle size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                            {(moreView === "diagnosis" || sequentialStep === "diagnosis") ? "Save diagnosis" : (moreView !== "diagnosis" && sequentialStep === "submit") ? "Submit finished work" : "Save finish summary"}
                          </button>
                        </div>
                        ) : null}
                      </form>
                    </SectionCard>
                  ) : null}

                  {showStepPage && sequentialStep === "claim" && selectedRepair.status === "ready_for_pickup" ? (
                    <SectionCard sectionId="repair-claim" eyebrow="Pickup" title={isCustomerMode ? "Claim your repaired device" : "Claim code and release verification"} description={isCustomerMode ? "Show this code at the shop when you pick up your device. The shop verifies it to release your unit." : "Ask the customer for their claim code and verify it here to release the unit."}>
                      {selectedRepair.claim?.otp ? (
                      <div className="rounded-[24px] border border-cyan-400/20 bg-cyan-500/10 p-4">
                        <p className="text-xs uppercase tracking-[0.28em] text-cyan-100/80">Claim code</p>
                        <p className="mt-3 text-3xl font-semibold tracking-[0.18em] text-white">{selectedRepair.claim.otp}</p>
                        <p className="mt-3 text-sm leading-6 text-cyan-100/90">
                          Expires {selectedRepair.claim?.expiresAt ? formatRepairDateTime(selectedRepair.claim.expiresAt) : "when picked up"}.
                        </p>
                      </div>
                      ) : (
                        <p className="text-sm leading-6 text-slate-300">{isCustomerMode ? "Your claim code appears here after payment is settled." : "Payment must be settled first, then ask the customer for the code."}</p>
                      )}
                      {canOperatorManage && selectedRepair.status === "ready_for_pickup" && paymentSettled ? (
                        <div className="mt-4 space-y-4">
                          <Field label="Verify customer claim code">
                            <input value={claimCode} onChange={(event) => setClaimCode(event.target.value)} className={inputClassName()} placeholder="Enter the 6-digit pickup code" />
                          </Field>
                          <div className="flex justify-end">
                            <button
                              id="sequential-main-action"
                              type="button"
                              aria-hidden={oneStepDetail}
                              tabIndex={oneStepDetail ? -1 : undefined}
                              disabled={busyKey === "repair-claim" || !claimCode.trim()}
                              onClick={() => askConfirm({
                                title: "Verify claim release?",
                                summary: <p>Payment is {selectedRepair.quote?.paymentStatus}, unit is being released, and booking moves to Completed archive.</p>,
                                confirmLabel: "Confirm",
                                run: () => runAction("repair-claim", () => claimRepairRequest(selectedRepair._id, { otp: claimCode, confirmIrreversible: true }), "Repair item claimed successfully.")
                              })}
                              className={oneStepDetail ? "hidden" : "inline-flex min-h-[56px] items-center gap-2 rounded-full bg-brand-500 px-6 py-3 text-base font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"}
                            >
                              {busyKey === "repair-claim" ? <LoaderCircle size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                              Verify release
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </SectionCard>
                  ) : null}

                  {showStepPage && sequentialStep === "archive" && (canCustomerRate || selectedRepair.rating?.createdAt) ? (
                    <SectionCard sectionId="repair-rating" eyebrow="Feedback" title={isCustomerMode ? "Rate your repair experience" : "Customer repair rating"} description={isCustomerMode ? "Once the repair is complete, leave a quick rating and review here." : "Capture the service score and written feedback after the repair is completed."}>
                      {selectedRepair.rating?.createdAt ? (
                        <div className="rounded-[24px] border border-amber-400/20 bg-amber-500/10 p-4">
                          <p className="text-sm font-semibold text-white">Already rated {selectedRepair.rating.rating}/5</p>
                          <p className="mt-2 text-sm leading-6 text-amber-50/90">{selectedRepair.rating.comment || "No written review."}</p>
                        </div>
                      ) : null}
                      {canCustomerRate ? (
                        <form
                          className="mt-4 space-y-4"
                          onSubmit={async (event) => {
                            event.preventDefault();
                            await runAction(
                              "repair-rating",
                              () => submitRepairRating(selectedRepair._id, { rating: Number(ratingForm.rating), comment: ratingForm.comment }),
                              "Repair rating submitted."
                            );
                          }}
                        >
                          <Field label="Star rating">
                            <select value={ratingForm.rating} onChange={(event) => setRatingForm((current) => ({ ...current, rating: event.target.value }))} className={inputClassName()}>
                              {[5, 4, 3, 2, 1].map((value) => (
                                <option key={value} value={String(value)}>
                                  {value} / 5
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Field label="Review">
                            <textarea value={ratingForm.comment} onChange={(event) => setRatingForm((current) => ({ ...current, comment: event.target.value }))} rows={4} className={inputClassName("min-h-[120px]")} placeholder="Tell us about turnaround time, quality of the repair, and communication." />
                          </Field>
                          <div className="flex justify-end">
                            <button
                              id="sequential-main-action"
                              type="submit"
                              aria-hidden={oneStepDetail}
                              tabIndex={oneStepDetail ? -1 : undefined}
                              disabled={busyKey === "repair-rating"}
                              className={oneStepDetail ? "hidden" : "inline-flex min-h-[56px] items-center gap-2 rounded-full bg-brand-500 px-6 py-3 text-base font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"}
                            >
                              {busyKey === "repair-rating" ? <LoaderCircle size={15} className="animate-spin" /> : <Star size={15} />}
                              Submit rating
                            </button>
                          </div>
                        </form>
                      ) : null}
                    </SectionCard>
                  ) : null}

                  {showMoreSection("dispute") && (canCustomerDispute || canSellerDispute || isAdminMode || selectedRepair.dispute?.status === "open" || selectedRepair.dispute?.status === "resolved") ? (
                    <SectionCard sectionId="repair-dispute" eyebrow="Dispute desk" title="Repair dispute and admin intervention" description="Use this section when a quote, schedule, repair handling, or final outcome needs a formal review. Admin can close the dispute and leave a resolution note.">
                      {selectedRepair.dispute?.status === "resolved" ? (
                        <div className="mb-4 rounded-[24px] border border-emerald-400/20 bg-emerald-500/10 p-4 text-sm text-emerald-100">
                          <p className="font-semibold text-white">Dispute resolved</p>
                          <p className="mt-2 leading-6">{selectedRepair.dispute.resolutionNote || "Admin resolved this dispute."}</p>
                        </div>
                      ) : null}

                      {selectedRepair.dispute?.status === "open" ? (
                        <div className="mb-4 rounded-[24px] border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-100">
                          <p className="font-semibold text-white">Open dispute</p>
                          <p className="mt-2">{selectedRepair.dispute.reason || "Needs admin review"}</p>
                          {selectedRepair.dispute.message ? <p className="mt-2 leading-6">{selectedRepair.dispute.message}</p> : null}
                        </div>
                      ) : null}

                      {(canCustomerDispute || canSellerDispute) && selectedRepair.dispute?.status !== "open" ? (
                        <form
                          className="space-y-4"
                          onSubmit={async (event) => {
                            event.preventDefault();
                            await runAction(
                              "repair-dispute-open",
                              () => updateRepairDispute(selectedRepair._id, { action: "open", reason: disputeForm.reason, message: disputeForm.message }),
                              "Repair dispute opened."
                            );
                          }}
                        >
                          <Field label="Reason">
                            <input value={disputeForm.reason} onChange={(event) => setDisputeForm((current) => ({ ...current, reason: event.target.value }))} className={inputClassName()} placeholder="Needs admin review, pricing issue, quality concern" />
                          </Field>
                          <Field label="Details">
                            <textarea value={disputeForm.message} onChange={(event) => setDisputeForm((current) => ({ ...current, message: event.target.value }))} rows={4} className={inputClassName("min-h-[120px]")} placeholder="Explain what happened and why you need admin intervention." />
                          </Field>
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={busyKey === "repair-dispute-open"}
                              className="inline-flex items-center gap-2 rounded-full border border-rose-400/20 bg-rose-500/10 px-4 py-2 text-sm font-semibold text-rose-100 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {busyKey === "repair-dispute-open" ? <LoaderCircle size={15} className="animate-spin" /> : <ShieldAlert size={15} />}
                              Open dispute
                            </button>
                          </div>
                        </form>
                      ) : null}

                      {isAdminMode && selectedRepair.dispute?.status === "open" ? (
                        <form
                          className="space-y-4"
                          onSubmit={async (event) => {
                            event.preventDefault();
                            await runAction(
                              "repair-dispute-resolve",
                              () => updateRepairDispute(selectedRepair._id, { action: "resolve", resolutionNote: disputeForm.resolutionNote }),
                              "Repair dispute resolved."
                            );
                          }}
                        >
                          <Field label="Admin resolution note">
                            <textarea value={disputeForm.resolutionNote} onChange={(event) => setDisputeForm((current) => ({ ...current, resolutionNote: event.target.value }))} rows={4} className={inputClassName("min-h-[120px]")} placeholder="Summarize the decision, what was approved, and any follow-up needed." />
                          </Field>
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={busyKey === "repair-dispute-resolve"}
                              className="inline-flex items-center gap-2 rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {busyKey === "repair-dispute-resolve" ? <LoaderCircle size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                              Resolve dispute
                            </button>
                          </div>
                        </form>
                      ) : null}
                    </SectionCard>
                  ) : null}

                  {isAdminMode && showMoreSection("booking-ops") ? (
                    <SectionCard eyebrow="Booking" title="Customer confirmation" description="Mark whether the customer confirmed, did not show, or cancelled.">
                      <div className="mb-3 grid gap-3">
                        <Field label="Reason" helper="Required for no-show, cancelled by customer, or reopening confirmation.">
                          <input value={bookingOpsReason} onChange={(event) => setBookingOpsReason(event.target.value)} className={inputClassName()} placeholder="Customer did not arrive / cancelled by chat" />
                        </Field>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {[
                          ["confirmed", "Confirmed"],
                          ["unconfirmed", "Unconfirmed"],
                          ["no_show", "No-show"],
                          ["cancelled_by_customer", "Cancelled by customer"]
                        ].map(([value, label]) => (
                          <button key={value} type="button" disabled={busyKey === "booking-confirmation" || value === "unconfirmed" || (["no_show", "cancelled_by_customer"].includes(value) && !bookingOpsReason.trim())} aria-pressed={selectedRepair.bookingConfirmationStatus === value}
                            onClick={() => askConfirm({
                              title: `${label}?`,
                              summary: <p>{bookingOpsReason.trim() || "Booking confirmation update."} This stays in history.</p>,
                              confirmLabel: "Confirm",
                              run: () => runAction("booking-confirmation", () => api.patch(`/repairs/${selectedRepair._id}/booking-confirmation`, { bookingConfirmationStatus: value, reason: bookingOpsReason, confirmIrreversible: true }).then((r) => r.data), "Booking updated.")
                            })}
                            className={selectedRepair.bookingConfirmationStatus === value ? "min-h-[44px] rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white" : "min-h-[44px] rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white"}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </SectionCard>
                  ) : null}

                  {isAdminMode && showMoreSection("booking-ops") ? (
                    <SectionCard eyebrow="Deposit" title="Deposit status" description="Nothing is charged automatically. This only records what you agreed with the customer.">
                      <div className="mb-3 grid gap-3 md:grid-cols-2">
                        <Field label="Deposit amount (₱)" helper="Required before marking received. Amount stays after received/refunded.">
                          <input type="number" min="0" step="0.01" disabled={["received", "refunded"].includes(selectedRepair.depositStatus)} value={depositAmountInput} onChange={(event) => setDepositAmountInput(event.target.value)} className={inputClassName()} placeholder="Exact amount agreed" />
                        </Field>
                        <Field label="Reason" helper="Required for refund or requesting again after refund.">
                          <input value={bookingOpsReason} onChange={(event) => setBookingOpsReason(event.target.value)} className={inputClassName()} placeholder="Refund reason" />
                        </Field>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {[
                          ["none", "No deposit"],
                          ["requested", "Deposit requested"],
                          ["received", "Deposit received"],
                          ["refunded", "Deposit refunded"]
                        ].map(([value, label]) => (
                          <button key={value} type="button" disabled={busyKey === "booking-confirmation" || (value === "received" && !(Number(depositAmountInput || selectedRepair.depositAmount || 0) > 0)) || (value === "refunded" && !bookingOpsReason.trim()) || (["received", "refunded"].includes(selectedRepair.depositStatus) && ["none", "requested"].includes(value) && !(selectedRepair.depositStatus === "refunded" && value === "requested"))} aria-pressed={(selectedRepair.depositStatus || "none") === value}
                            onClick={() => askConfirm({
                              title: `${label}?`,
                              summary: <p>Deposit {peso(Number(depositAmountInput || selectedRepair.depositAmount || 0))}{bookingOpsReason.trim() ? ` — ${bookingOpsReason.trim()}` : ""}. Received deposit can only move to refunded, not erased.</p>,
                              confirmLabel: "Confirm",
                              run: () => runAction("booking-confirmation", () => api.patch(`/repairs/${selectedRepair._id}/booking-confirmation`, { depositStatus: value, depositAmount: depositAmountInput === "" ? undefined : Number(depositAmountInput), reason: bookingOpsReason, confirmIrreversible: true }).then((r) => r.data), "Deposit status updated.")
                            })}
                            className={(selectedRepair.depositStatus || "none") === value ? "min-h-[44px] rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white" : "min-h-[44px] rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white"}>
                            {label}
                          </button>
                        ))}
                        {selectedRepair.depositAmount ? <span className="text-sm text-slate-300">Deposit: {peso(selectedRepair.depositAmount)}</span> : null}
                      </div>
                    </SectionCard>
                  ) : null}

                  {(isSequentialDetail && showMoreSection("chat")) || isSellerMode ? (
                  <SectionCard
                    sectionId="repair-chat"
                    eyebrow="Repair chat"
                    title={isCustomerMode ? "Message your repair desk" : "Chat without losing the repair context"}
                    description={isCustomerMode ? "Send a message here without leaving this repair booking." : "Open the repair chat with the device and request details already attached."}
                    className={isNativeApp ? "rounded-[28px] p-4" : ""}
                    actions={
                      <>
                        <button type="button" onClick={() => handleOpenRepairChat(selectedRepair)} className="inline-flex items-center gap-2 rounded-full bg-brand-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-600">
                          <MessageSquare size={15} />
                          {isCustomerMode ? "Open chat" : "Repair chat"}
                        </button>
                        <Link to={selectedRepair.links?.chat || "/messages"} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white transition hover:bg-white/10">
                          <ArrowUpRight size={15} />
                          {isNativeApp ? "Inbox" : isCustomerMode ? "Open full messages page" : "Full inbox page"}
                        </Link>
                      </>
                    }
                  >
                    <RepairInlineChat
                      repairId={selectedRepair._id}
                      mineRole={isCustomerMode ? "customer" : "admin"}
                    />
                  </SectionCard>
                  ) : null}

                  {isAdminMode && showMoreSection("tools") ? (
                    <Suspense fallback={null}>
                    <Phase3RepairPanel
                      key={`${selectedRepair._id}-tools`}
                      sections={["costing", "warranty", "parts", "photos", "tracking", "templates"]}
                      repair={selectedRepair}
                      onUpdated={(updated) =>
                        setRepairRequests((current) => upsertRepair(current, updated))
                      }
                    />
                    </Suspense>
                  ) : null}

                  {attachmentGalleryGroups.length && showMoreSection("media") ? (
                    <SectionCard sectionId="repair-media" eyebrow="Media record" title={isCustomerMode ? "Photos, videos, and repair proof" : "Repair attachments and visual proof"} description={isCustomerMode ? "Open this only when you want to review the images and videos attached to your repair booking." : "All uploads remain grouped by purpose so the repair stays easy to audit and verify later."} className={isNativeApp ? "rounded-[28px] p-4" : ""}>
                      {isCustomerMode ? (
                          <div className="space-y-4">
                            {attachmentGalleryGroups.map((group) => (
                              <AttachmentGallery key={group.key} title={group.label} attachments={group.attachments} />
                            ))}
                          </div>
                      ) : (
                        <div className="space-y-4">
                          {attachmentGalleryGroups.map((group) => (
                            <AttachmentGallery key={group.key} title={group.label} attachments={group.attachments} />
                          ))}
                        </div>
                      )}
                    </SectionCard>
                  ) : null}

                  {(isSequentialDetail && showMoreSection("history")) || isSellerMode ? (
                  <SectionCard sectionId="repair-history" eyebrow="History" title={isCustomerMode ? "Timeline and repair record" : "Timeline, archive, and service record"} description={isCustomerMode ? "Open this when you want to review older updates, the archived summary, and your repair record." : "Review how the repair moved from intake to release, including branch handoff, approvals, and recent updates."} className={isNativeApp ? "rounded-[28px] p-4" : ""}>
                    {isCustomerMode ? (
                      <>
                        {["completed", "cancelled"].includes(selectedRepair.status) ? (
                      <div className="mb-4 rounded-[24px] border border-emerald-400/20 bg-emerald-500/10 p-4 text-sm leading-7 text-emerald-100">
                        <p className="font-semibold text-white">Archived repair snapshot</p>
                        <p className="mt-2">
                          {selectedRepair.status === "completed"
                            ? `Completed ${selectedRepair.completedAt ? formatRepairDateTime(selectedRepair.completedAt) : "recently"} with warranty ${selectedRepair.warranty?.expiresAt ? `until ${formatRepairDateTime(selectedRepair.warranty.expiresAt, { month: "short", day: "numeric", year: "numeric" })}` : "not specified"}.`
                            : `Cancelled ${selectedRepair.cancelledAt ? formatRepairDateTime(selectedRepair.cancelledAt) : "recently"}.`}
                        </p>
                        <p className="mt-2 text-emerald-50/90">
                          Payment {selectedRepair.invoice?.paymentStatus || "unpaid"}
                        </p>
                      </div>
                        ) : null}

                        <HistoryList title="Recent timeline" items={(selectedRepair.timeline || []).slice().reverse()} emptyLabel="No timeline updates yet." />
                      </>
                    ) : (
                      <>
                        {["completed", "cancelled"].includes(selectedRepair.status) ? (
                          <div className="mb-4 rounded-[24px] border border-emerald-400/20 bg-emerald-500/10 p-4 text-sm leading-7 text-emerald-100">
                            <p className="font-semibold text-white">Archived repair snapshot</p>
                            <p className="mt-2">
                              {selectedRepair.status === "completed"
                                ? `Completed ${selectedRepair.completedAt ? formatRepairDateTime(selectedRepair.completedAt) : "recently"} with warranty ${selectedRepair.warranty?.expiresAt ? `until ${formatRepairDateTime(selectedRepair.warranty.expiresAt, { month: "short", day: "numeric", year: "numeric" })}` : "not specified"}.`
                                : `Cancelled ${selectedRepair.cancelledAt ? formatRepairDateTime(selectedRepair.cancelledAt) : "recently"}.`}
                            </p>
                            <p className="mt-2 text-emerald-50/90">
                              Parts used total: {peso(selectedRepair.invoice?.partsUsedTotal || 0)} - Payment {selectedRepair.invoice?.paymentStatus || "unpaid"}
                            </p>
                          </div>
                        ) : null}

                        <HistoryList title="Recent timeline" items={(selectedRepair.timeline || []).slice().reverse()} emptyLabel="No timeline updates yet." />

                        {isAdminMode ? (
                          <div className="mt-4 space-y-4">
                            <HistoryList
                              title="Process history"
                              items={(selectedRepair.process?.history || []).slice().reverse().map((item, index) => ({
                                _id: item._id || `process-${index}-${item.createdAt || ""}`,
                                label: `${item.action} (${item.fromStatus || "start"} -> ${item.toStatus || selectedRepair.status})`,
                                message: [item.summary, item.reason ? `Reason: ${item.reason}` : "", item.irreversible ? "Final step" : ""].filter(Boolean).join(" "),
                                actorName: item.actorName,
                                actorRole: item.actorRole,
                                createdAt: item.createdAt
                              }))}
                              emptyLabel="No locked process entries yet."
                              tone="audit"
                            />
                            <HistoryList title="Admin audit trail" items={(selectedRepair.auditTrail || []).slice().reverse()} emptyLabel="No audit entries yet." tone="audit" />
                          </div>
                        ) : null}
                      </>
                    )}
                  </SectionCard>
                  ) : null}
                </div>
              </div>
            </fieldset>
          ) : (
            <SectionCard eyebrow="Repair detail" title={isAdminDetail ? "Repair not found" : "Choose a repair request"} description={isAdminDetail ? "This repair may have been removed, or the link is wrong." : "Open a repair request from the queue to see the quote, chat, schedule, attachments, and admin controls."}>
              <div className="rounded-[28px] border border-dashed border-white/10 px-6 py-16 text-center text-sm text-slate-400">
                {isAdminDetail ? (
                  <Link to="/admin/repairs" className="font-semibold text-white underline underline-offset-4">Back to all repairs</Link>
                ) : (
                  "Pick a repair request from the queue to start working."
                )}
              </div>
            </SectionCard>
          )}
        </main>
        ) : null}
      </div>
      <ConfirmSheet
        open={Boolean(confirmAction)}
        title={confirmAction?.title || ""}
        summary={confirmAction?.summary}
        confirmLabel={confirmAction?.confirmLabel || "Confirm"}
        danger={Boolean(confirmAction?.danger)}
        onBack={() => setConfirmAction(null)}
        onConfirm={async () => {
          const action = confirmAction;
          setConfirmAction(null);
          await action?.run?.();
        }}
      />
      {sequentialMainAction ? createPortal(
        <div className="fixed inset-x-3 bottom-20 z-40 mx-auto max-w-3xl rounded-[24px] border border-white/15 bg-slate-950/90 p-2 shadow-2xl backdrop-blur sm:bottom-6" aria-label="Main action">
          <button
            type="button"
            onClick={sequentialMainAction.onClick}
            disabled={Boolean(sequentialMainAction.disabled)}
            className="inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-full bg-brand-500 px-6 py-3 text-base font-extrabold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {sequentialMainAction.label}
          </button>
        </div>, document.body
      ) : null}
    </div>
  );
}
