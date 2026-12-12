const trackerService = require("../services/jobCardStaffTrackerService");

const get12HourJobCardsController = async (req, res) => {
    try {
        const { search, page, limit, shift } = req.query;
        const result = await trackerService.get12HourJobCardsService({ search, page, limit, shift });
        return res.status(200).json({
            success: true,
            data: result.jobs,
            todayDate: result.todayDate,
            pagination: result.pagination
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const getJobCardTrackingCalendarController = async (req, res) => {
    try {
        const { jobCardId } = req.params;
        const result = await trackerService.getJobCardTrackingCalendarService(jobCardId);
        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        const statusCode = /not found/i.test(error.message) ? 404 : 400;
        return res.status(statusCode).json({ success: false, message: error.message });
    }
};

const markJobCardStaffStatusController = async (req, res) => {
    try {
        const adminId = req.user?.id || req.user?._id || null;
        const { jobCardId, date, staffStatus, backupStaffName, staffName, staffCheckInTime, remarks } = req.body || {};

        const result = await trackerService.markJobCardStaffStatusService({
            jobCardId,
            date,
            staffStatus,
            backupStaffName: backupStaffName || staffName,
            staffCheckInTime,
            remarks,
            adminId
        });

        return res.status(200).json({
            success: true,
            message:
                result.tracker?.staffStatus === "backup"
                    ? (result.whatsapp?.sent
                        ? "Backup staff saved and client notified on WhatsApp."
                        : "Backup staff saved (WhatsApp notification skipped/failed).")
                    : `Staff status marked as "${result.tracker?.staffStatus}"`,
            data: result
        });
    } catch (error) {
        const statusCode = /not found/i.test(error.message) ? 404 : 400;
        return res.status(statusCode).json({ success: false, message: error.message });
    }
};

module.exports = {
    get12HourJobCardsController,
    getJobCardTrackingCalendarController,
    markJobCardStaffStatusController
};
