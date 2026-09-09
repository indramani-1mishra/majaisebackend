const express = require("express");
const router = express.Router();
const workerleadController = require("../controllers/workerleadController");
const { authMiddleware, optionalAdminAuth } = require("../middleware/authmiddleware");

// Public Applicant / Lead Capture Routes
router.post("/send-otp", workerleadController.sendOtp);
router.post("/verify-otp", workerleadController.verifyOtp);
router.post("/create", workerleadController.createLead);
router.post("/apply", workerleadController.createLead);

// Admin Protected Routes
router.get("/scheduled", workerleadController.getScheduledLeads);
router.get("/getall", authMiddleware, workerleadController.getAllLeads);
router.get("/", authMiddleware, workerleadController.getAllLeads);

router.get("/get/:id", authMiddleware, workerleadController.getLeadById);
router.get("/:id", authMiddleware, workerleadController.getLeadById);

router.put("/schedule/:id", workerleadController.scheduleCall);

// Status update routes (both /status/:id and /:id/status, supporting PATCH and PUT)
router.patch("/status/:id", workerleadController.updateWorkerStatus);
router.put("/status/:id", workerleadController.updateWorkerStatus);
router.patch("/:id/status", workerleadController.updateWorkerStatus);
router.put("/:id/status", workerleadController.updateWorkerStatus);

// Call status update routes
router.patch("/call-status/:id", workerleadController.updateWorkerStatus);
router.put("/call-status/:id", workerleadController.updateWorkerStatus);
router.patch("/:id/call-status", workerleadController.updateWorkerStatus);
router.put("/:id/call-status", workerleadController.updateWorkerStatus);

// General update routes
router.put("/update/:id", workerleadController.updateLead);
router.patch("/update/:id", workerleadController.updateLead);
router.put("/:id", workerleadController.updateLead);
router.patch("/:id", workerleadController.updateLead);

router.delete("/delete/:id", authMiddleware, workerleadController.deleteLead);
router.delete("/:id", authMiddleware, workerleadController.deleteLead);

module.exports = router;
