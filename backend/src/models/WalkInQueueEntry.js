import { Schema, defineModel, ObjectId } from "../db/model.js";

// Phase 3 walk-in queue. Customer name/phone/note are admin-only; the
// public display serializes queue number, status, and service only.
const walkInQueueEntrySchema = new Schema(
  {
    queueNumber: { type: Number, required: true },
    dateKey: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["waiting", "serving", "done", "cancelled"],
      default: "waiting"
    },
    serviceLabel: { type: String, default: "", trim: true },
    deviceType: { type: String, default: "", trim: true },
    customerName: { type: String, default: "", trim: true },
    contactNumber: { type: String, default: "", trim: true },
    note: { type: String, default: "", trim: true },
    repairRequest: { type: ObjectId, ref: "RepairRequest", default: null },
    servedAt: { type: Date, default: null },
    doneAt: { type: Date, default: null }
  },
  { timestamps: true }
);

export const WalkInQueueEntry = defineModel("WalkInQueueEntry", walkInQueueEntrySchema, {
  table: "walk_in_queue"
});
