const express = require("express");
const router = express.Router();
const trackerController = require("../controllers/jobCardStaffTrackerController");
const { authMiddleware, isPermission } = require("../middleware/authmiddleware");

// 1. List active (assigned/ongoing) 12-hour JobCards with minimal display fields
router.get("/12hr-jobs", authMiddleware, isPermission("jobCardStaffTracker", "view"), trackerController.get12HourJobCardsController);

// 2. Mark / update staff status (present, absent, backup) for a specific YYYY-MM-DD date
router.post("/mark", authMiddleware, isPermission("jobCardStaffTracker", "update"), trackerController.markJobCardStaffStatusController);

// 3. Get calendar tracking map for a specific 12-hour JobCard
router.get("/:jobCardId", authMiddleware, isPermission("jobCardStaffTracker", "view"), trackerController.getJobCardTrackingCalendarController);

module.exports = router;
