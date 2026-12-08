const express = require("express");
const router = express.Router();
const {
    respondToDutyConfirmation,
    getWorkerTodayDuties,
    getDutyConfirmations,
    getDutyConfirmationStats,
    getWorkerDutyHistory,
    approveDutyPenalty
} = require("../controllers/dutyConfirmationController");
const { authMiddleware, allowAnyAuth } = require("../middleware/authmiddleware");

// Mobile app: Worker fetches today's 12-hour duties & confirmation status for Home Page box
router.get("/worker/:workerId/today", allowAnyAuth, getWorkerTodayDuties);

// Mobile app: Worker confirms or declines duty (from call screen or home page box)
router.post("/respond", allowAnyAuth, respondToDutyConfirmation);

// Admin: Get stats summary
router.get("/stats", authMiddleware, getDutyConfirmationStats);

// Admin: Get live duty confirmations & replacement alerts
router.get("/", authMiddleware, getDutyConfirmations);

// Admin: Get worker duty compliance and refusal dossier
router.get("/worker/:workerId", authMiddleware, getWorkerDutyHistory);

// Admin: Approve or waive 2-day salary penalty
router.post("/:id/penalty", authMiddleware, approveDutyPenalty);
router.post("/:id/approve-penalty", authMiddleware, approveDutyPenalty);

module.exports = router;
