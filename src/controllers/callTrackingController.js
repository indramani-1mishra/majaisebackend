const callTrackingService = require("../services/callTrackingService");
const { hasUserPermission } = require("../middleware/authmiddleware");

const currentAdmin = (req) => ({ id: req.user?.id || req.user?._id, role: req.user?.role });

const canViewOthers = (user) =>
    hasUserPermission(user, [
        { module: "admin", action: "view" },
        { module: "workerLead", action: "performance" },
    ]);

const canViewLeads = (user) => hasUserPermission(user, [{ module: "workerLead", action: "view" }]);

/** The admin whose data is requested: someone else only with performance access. */
const targetAdminId = (req) => {
    const requested = req.params.adminId || req.query.adminId;
    const me = currentAdmin(req).id;
    if (!requested || String(requested) === String(me)) return me;
    if (!canViewOthers(req.user)) {
        const err = new Error("You don't have permission to view another member's calls");
        err.statusCode = 403;
        throw err;
    }
    return requested;
};

const fail = (res, error) =>
    res.status(error.statusCode || 400).json({ success: false, error: error.message, message: error.message });

const getConsent = async (req, res) => {
    try {
        res.status(200).json({ success: true, data: await callTrackingService.getConsent(currentAdmin(req).id) });
    } catch (error) { fail(res, error); }
};

const giveConsent = async (req, res) => {
    try {
        res.status(200).json({ success: true, data: await callTrackingService.giveConsent(currentAdmin(req).id, req.body || {}) });
    } catch (error) { fail(res, error); }
};

const revokeConsent = async (req, res) => {
    try {
        res.status(200).json({ success: true, data: await callTrackingService.revokeConsent(currentAdmin(req).id) });
    } catch (error) { fail(res, error); }
};

const syncCallLogs = async (req, res) => {
    try {
        const data = await callTrackingService.syncCallLogs(currentAdmin(req), req.body);
        res.status(200).json({ success: true, data, message: "Call logs synced" });
    } catch (error) { fail(res, error); }
};

const recordAfterCall = async (req, res) => {
    try {
        const data = await callTrackingService.recordAfterCall(currentAdmin(req), req.body);
        res.status(200).json({ success: true, data, message: "Call outcome saved" });
    } catch (error) { fail(res, error); }
};

const listCallLogs = async (req, res) => {
    try {
        const data = await callTrackingService.listCallLogs({ ...req.query, adminId: targetAdminId(req), leadId: undefined });
        res.status(200).json({ success: true, data });
    } catch (error) { fail(res, error); }
};

const listLeadCallLogs = async (req, res) => {
    try {
        // With workerLead:view (or as admin) see every caller's calls to this lead; otherwise only your own.
        const adminId = canViewLeads(req.user) ? undefined : currentAdmin(req).id;
        const data = await callTrackingService.listCallLogs({ ...req.query, adminId, leadId: req.params.leadId });
        res.status(200).json({ success: true, data });
    } catch (error) { fail(res, error); }
};

const getCallStats = async (req, res) => {
    try {
        const data = await callTrackingService.getCallStats({ ...req.query, adminId: targetAdminId(req) });
        res.status(200).json({ success: true, data });
    } catch (error) { fail(res, error); }
};

module.exports = {
    getConsent,
    giveConsent,
    revokeConsent,
    syncCallLogs,
    recordAfterCall,
    listCallLogs,
    listLeadCallLogs,
    getCallStats,
};
