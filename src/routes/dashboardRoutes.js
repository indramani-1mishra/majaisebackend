const express = require("express");
const router = express.Router();
const dashboardService = require("../services/dashboardService");
const { authMiddleware, isPermission } = require("../middleware/authmiddleware");

// GET /api/dashboard/summary?filter=today&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
router.get("/summary", authMiddleware, isPermission("dashboard", "view"), async (req, res) => {
    try {
        const { filter, startDate, endDate } = req.query;
        const response = await dashboardService.getAdminDashboardSummary(filter, { startDate, endDate });
        res.status(200).json({
            success: true,
            data: response,
            message: `Dashboard summary (${filter || 'all'}) fetched successfully`
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
