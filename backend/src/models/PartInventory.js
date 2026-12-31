import { Schema, defineModel } from "../db/model.js";

// Phase 3: admin parts inventory. Cost/supplier data is admin-only and is
// never serialized on public repair tracking or the estimate calculator.
const partInventorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    // Exact variant (e.g. frame size / connector type) so a part for a
    // look-alike model is not linked by mistake. Admin-entered only.
    variant: { type: String, default: "", trim: true },
    compatibleModels: { type: [String], default: [] },
    stock: { type: Number, default: 0 },
    cost: { type: Number, default: 0 },
    supplierNote: { type: String, default: "", trim: true },
    lowStockThreshold: { type: Number, default: 1 },
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export const PartInventory = defineModel("PartInventory", partInventorySchema, {
  table: "parts_inventory"
});
