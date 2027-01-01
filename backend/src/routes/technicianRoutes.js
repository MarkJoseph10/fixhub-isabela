import { Router } from "express";
import {
  acceptTechnicianInvite,
  adminEarnings,
  assignTechnicianAdmin,
  createTechnicianAdmin,
  deactivateTechnicianAdmin,
  finalApprovalAdmin,
  listTechniciansAdmin,
  markPayoutPaidAdmin,
  respondAssignmentTechnician,
  submitForApprovalTechnician,
  technicianDashboard,
  updateMyAvailability,
  updateTechnicianAdmin
} from "../controllers/technicianController.js";
import { authorize, protect } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const router = Router();
const adminOnly = [protect, authorize("admin")];
const technicianOnly = [protect, authorize("technician")];
const inviteLimit = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxAttempts: 10,
  message: "Too many invite attempts. Please try again in a few minutes."
});

// Public invite accept (token is hashed at rest, single use, 7 days).
router.post("/invite/accept", inviteLimit, acceptTechnicianInvite);

// Admin only: accounts, assignment, final approval, payout.
router.get("/admin", ...adminOnly, listTechniciansAdmin);
router.post("/admin", ...adminOnly, createTechnicianAdmin);
router.get("/admin/earnings", ...adminOnly, adminEarnings);
router.patch("/admin/:id", ...adminOnly, updateTechnicianAdmin);
router.post("/admin/:id/deactivate", ...adminOnly, deactivateTechnicianAdmin);
router.post("/repairs/:id/assign", ...adminOnly, assignTechnicianAdmin);
router.post("/repairs/:id/final-approval", ...adminOnly, finalApprovalAdmin);
router.post("/repairs/:id/payout", ...adminOnly, markPayoutPaidAdmin);

// Technician only: own dashboard/availability, respond + submit on
// jobs assigned to them (controller IDOR-checks the assignee).
router.get("/me", ...technicianOnly, technicianDashboard);
router.patch("/me/availability", ...technicianOnly, updateMyAvailability);
router.post("/repairs/:id/respond", ...technicianOnly, respondAssignmentTechnician);
router.post("/repairs/:id/submit-for-approval", ...technicianOnly, submitForApprovalTechnician);

export default router;
