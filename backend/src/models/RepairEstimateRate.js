import { Schema, defineModel } from "../db/model.js";

// Phase 3 estimate calculator rates, entered by admin only. No rows means
// no price range is shown publicly; prices are never invented in code.
const repairEstimateRateSchema = new Schema(
  {
    serviceKey: { type: String, required: true, trim: true },
    deviceType: { type: String, default: "", trim: true },
    // Stable issue-choice key (estimateChoices.js); "" = all issues.
    // issueKeyword stays for legacy free-text rates.
    issueKey: { type: String, default: "", trim: true },
    issueKeyword: { type: String, default: "", trim: true },
    minPrice: { type: Number, required: true },
    maxPrice: { type: Number, required: true },
    note: { type: String, default: "", trim: true },
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export const RepairEstimateRate = defineModel("RepairEstimateRate", repairEstimateRateSchema, {
  table: "repair_estimate_rates"
});
