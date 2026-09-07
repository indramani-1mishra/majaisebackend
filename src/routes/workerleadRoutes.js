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
router.put("/update/:id", authMiddleware, workerleadController.updateLead);
router.put("/:id", authMiddleware, workerleadController.updateLead);

router.delete("/delete/:id", authMiddleware, workerleadController.deleteLead);
router.delete("/:id", authMiddleware, workerleadController.deleteLead);

module.exports = router;
