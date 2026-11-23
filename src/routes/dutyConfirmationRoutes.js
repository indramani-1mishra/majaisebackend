const express = require("express");
const router = express.Router();
const {
    respondToDutyConfirmation,
    getDutyConfirmations,
    getWorkerDutyHistory,
    approveDutyPenalty
} = require("../controllers/dutyConfirmationController");
const { authMiddleware, allowAnyAuth } = require("../middleware/authmiddleware");

// Mobile app: Worker confirms or declines duty
router.post("/respond", allowAnyAuth, respondToDutyConfirmation);

// Admin: Get live duty confirmations & replacement alerts
router.get("/", authMiddleware, getDutyConfirmations);

// Admin: Get worker duty compliance and refusal dossier
router.get("/worker/:workerId", authMiddleware, getWorkerDutyHistory);

// Admin: Approve or waive 2-day salary penalty
router.post("/:id/penalty", authMiddleware, approveDutyPenalty);

module.exports = router;
