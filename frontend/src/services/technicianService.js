import api from "../api/client";
export const fetchTechniciansAdmin = (repairId) => api.get("/technicians/admin", { params: repairId ? { repairId } : {} }).then(r => r.data);
export const createTechnicianAdmin = (payload) => api.post("/technicians/admin", payload).then(r => r.data);
export const updateTechnicianAdmin = (id, payload) => api.patch(`/technicians/admin/${id}`, payload).then(r => r.data);
export const deactivateTechnicianAdmin = (id, payload) => api.post(`/technicians/admin/${id}/deactivate`, payload).then(r => r.data);
export const fetchAdminEarnings = () => api.get("/technicians/admin/earnings").then(r => r.data);
export const assignTechnician = (repairId, payload) => api.post(`/technicians/repairs/${repairId}/assign`, payload).then(r => r.data);
export const finalApproval = (repairId, payload) => api.post(`/technicians/repairs/${repairId}/final-approval`, payload).then(r => r.data);
export const markPayoutPaid = (repairId, payload) => api.post(`/technicians/repairs/${repairId}/payout`, payload).then(r => r.data);
export const fetchTechnicianDashboard = () => api.get("/technicians/me").then(r => r.data);
export const updateMyAvailability = (availability) => api.patch("/technicians/me/availability", { availability }).then(r => r.data);
export const respondAssignment = (repairId, payload) => api.post(`/technicians/repairs/${repairId}/respond`, payload).then(r => r.data);
export const submitForApproval = (repairId, payload) => api.post(`/technicians/repairs/${repairId}/submit-for-approval`, payload).then(r => r.data);
export const acceptTechnicianInvite = (payload) => api.post("/technicians/invite/accept", payload).then(r => r.data);
// Legacy seller-technician application (unrouted, kept for old imports).
export const applyAsTechnician = (payload) => api.post("/users/seller/technician/apply", payload).then(r => r.data);
export const fetchTechnicianApplications = () => api.get("/users/seller/technician/applications").then(r => r.data);
export const reviewTechnicianApplication = (id, payload) => api.patch(`/users/seller/technician/applications/${id}`, payload).then(r => r.data);
