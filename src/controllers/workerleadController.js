const workerleadService = require('../services/workerleadService');

const sendOtp = async (req, res) => {
    try {
        const { phone } = req.body;
        const lead = await workerleadService.sendOtp(phone);
        res.status(200).json({ success: true, message: "OTP sent successfully", data: lead });
    } catch (error) {
        res.status(400).json({ success: false, error: error.message });
    }
};

const verifyOtp = async (req, res) => {
    try {
        const { phone, otp } = req.body;
        const lead = await workerleadService.verifyOtp(phone, otp);
        res.status(200).json({ success: true, message: "OTP verified successfully", data: lead });
    } catch (error) {
        res.status(400).json({ success: false, error: error.message });
    }
};

const createLead = async (req, res) => {
    try {
        const lead = await workerleadService.createLead(req.body);
        res.status(201).json({ success: true, message: "Lead submitted successfully", data: lead });
    } catch (error) {
        res.status(400).json({ success: false, error: error.message });
    }
};

const getAllLeads = async (req, res) => {
    try {
        const { search, page, limit, status, callStatus, assignedHr } = req.query;
        const leads = await workerleadService.getAllLeads(search, page, limit, status, callStatus, assignedHr);
        res.status(200).json({ success: true, data: leads });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};

const getLeadById = async (req, res) => {
    try {
        const lead = await workerleadService.getLeadById(req.params.id);
        if (!lead) {
            return res.status(404).json({ success: false, error: "Lead not found" });
        }
        res.status(200).json({ success: true, data: lead });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};

const updateLead = async (req, res) => {
    try {
        const lead = await workerleadService.updateLead(req.params.id, req.body);
        res.status(200).json({ success: true, message: "Lead updated successfully", data: lead });
    } catch (error) {
        res.status(400).json({ success: false, error: error.message });
    }
};

const deleteLead = async (req, res) => {
    try {
        const lead = await workerleadService.deleteLead(req.params.id);
        res.status(200).json({ success: true, message: "Lead deleted successfully", data: lead });
    } catch (error) {
        res.status(400).json({ success: false, error: error.message });
    }
};

const getScheduledLeads = async (req, res) => {
    try {
        const leads = await workerleadService.findScheduledLeads();
        res.status(200).json({ success: true, data: leads });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};

const updateWorkerStatus = async (req, res) => {
    try {
        const payload = { ...req.body };
        if (!payload.assignedHr && req.user?.id) {
            payload.assignedHr = req.user.id;
        }

        const lead = await workerleadService.updateWorkerStatus(req.params.id, payload);
        res.status(200).json({
            success: true,
            message: "Worker lead status updated successfully",
            data: lead
        });
    } catch (error) {
        res.status(400).json({ success: false, error: error.message });
    }
};

const scheduleCall = async (req, res) => {
    try {
        const scheduleTime = req.body.scheduleTime || req.body.scheduletime || req.body.scheduledCallDateAndTime;
        const assignedHr = req.body.assignedHr || req.body.hrId || req.user?.id;
        const remark = req.body.remark;
        const result = await workerleadService.schedulecall(req.params.id, scheduleTime, assignedHr, remark);
        res.status(200).json({ success: true, message: "Lead scheduled successfully", data: result });
    } catch (error) {
        res.status(400).json({ success: false, error: error.message });
    }
};

module.exports = {
    sendOtp,
    verifyOtp,
    createLead,
    getAllLeads,
    getLeadById,
    updateLead,
    updateWorkerStatus,
    deleteLead,
    getScheduledLeads,
    scheduleCall
};