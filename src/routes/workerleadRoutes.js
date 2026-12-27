const express = require("express");
const router = express.Router();
const workerleadController = require("../controllers/workerleadController");
const { authMiddleware, optionalAdminAuth, isPermission, isAnyPermission, isAdmin } = require("../middleware/authmiddleware");
// Facebook Lead Webhook
router.get(
    "/webhooks/facebook",
    workerleadController.facebookWebhookVerification
);

router.post(
    "/webhooks/facebook",
    workerleadController.facebookLeadWebhook
);
// Public Applicant / Lead Capture Routes
router.post("/send-otp", workerleadController.sendOtp);
router.post("/verify-otp", workerleadController.verifyOtp);
router.post("/create", workerleadController.createLead);
router.post("/apply", workerleadController.createLead);

// Admin Protected Routes
const canViewStaffPerformance = isAnyPermission([
    { module: "admin", action: "view" },
    { module: "workerLead", action: "performance" }
]);

router.put("/update-status", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateleadStatusbyAdminRole);
router.get("/workerleadsbythierRole", authMiddleware, workerleadController.getWorkerLeadsbyRole);
router.get("/lead-count-by-role", authMiddleware, canViewStaffPerformance, workerleadController.getleadCountByTheirRoleAndId);
router.get("/lead-count-by-role/:id", authMiddleware, canViewStaffPerformance, workerleadController.getleadCountByTheirRoleAndId);
router.get("/status-leads", authMiddleware, canViewStaffPerformance, workerleadController.getLeadsByStatusAndAdmin);
router.get("/status-leads/:id", authMiddleware, canViewStaffPerformance, workerleadController.getLeadsByStatusAndAdmin);
router.get("/leads-by-status", authMiddleware, canViewStaffPerformance, workerleadController.getLeadsByStatusAndAdmin);
router.get("/scheduled", authMiddleware, workerleadController.getScheduledLeads);
router.get("/getall", authMiddleware, isPermission("workerLead", "view"), workerleadController.getAllLeads);
router.get("/", authMiddleware, isPermission("workerLead", "view"), workerleadController.getAllLeads);

router.get("/history/:leadId", authMiddleware, isPermission("workerLead", "view"), workerleadController.getLeadOnboardingHistory);
router.get("/get/:id", authMiddleware, isPermission("workerLead", "view"), workerleadController.getLeadById);
router.get("/:id", authMiddleware, isPermission("workerLead", "view"), workerleadController.getLeadById);

router.post("/:id/retry-whatsapp", authMiddleware, isPermission("workerLead", "update"), workerleadController.retryWorkerAppLinkWhatsapp);
router.post("/retry-whatsapp/:id", authMiddleware, isPermission("workerLead", "update"), workerleadController.retryWorkerAppLinkWhatsapp);

router.put("/schedule/:id", authMiddleware, isPermission("workerLead", "update"), workerleadController.scheduleCall);
router.patch("/schedule/:id", authMiddleware, isPermission("workerLead", "update"), workerleadController.scheduleCall);

// Status update routes (both /status/:id and /:id/status, supporting PATCH and PUT)
router.patch("/status/:id", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateWorkerStatus);
router.put("/status/:id", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateWorkerStatus);
router.patch("/:id/status", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateWorkerStatus);
router.put("/:id/status", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateWorkerStatus);

// Call status update routes
router.patch("/call-status/:id", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateWorkerStatus);
router.put("/call-status/:id", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateWorkerStatus);
router.patch("/:id/call-status", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateWorkerStatus);
router.put("/:id/call-status", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateWorkerStatus);

// General update routes
router.put("/update/:id", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateLead);
router.patch("/update/:id", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateLead);
router.put("/:id", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateLead);
router.patch("/:id", authMiddleware, isPermission("workerLead", "update"), workerleadController.updateLead);

router.delete("/delete/:id", authMiddleware, isPermission("workerLead", "delete"), workerleadController.deleteLead);
router.delete("/:id", authMiddleware, isPermission("workerLead", "delete"), workerleadController.deleteLead);

module.exports = router;
