const workerleadService = require('../services/workerleadService');
const { FACEBOOK_VERIFY_TOKEN, FACEBOOK_ACCESS_TOKEN } = require('../config/serverConfig');
const { hasUserPermission } = require('../middleware/authmiddleware');
const axios = require('axios');
//const mongoose = require('mongoose');

const sendOtp = async (req, res) => {
    try {
        const { phone } = req.body;
        const lead = await workerleadService.sendOtp(phone);
        res.status(200).json({ success: true, message: "OTP sent successfully", data: lead });
    } catch (error) {
        res.status(400).json({ success: false, error: error.message });
    }
};


const facebookWebhookVerification = (req, res) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];

    if (
        mode === "subscribe" &&
        token === FACEBOOK_VERIFY_TOKEN
    ) {
        return res.status(200).send(challenge);
    }

    return res.sendStatus(403);
};

const facebookLeadWebhook = async (req, res) => {
    try {
        console.log(
            "Facebook Webhook:",
            JSON.stringify(req.body, null, 2)
        );

        const leadId =
            req.body.entry?.[0]?.changes?.[0]?.value?.leadgen_id;

        console.log("Facebook Lead ID:", leadId);

        if (!leadId) {
            return res.sendStatus(400);
        }

        const response = await axios.get(
            `https://graph.facebook.com/${leadId}`,
            {
                params: {
                    access_token: process.env.FACEBOOK_ACCESS_TOKEN,
                },
            }
        );

        console.log(response.data);

        const fieldData = Array.isArray(response.data?.field_data) ? response.data.field_data : [];

        const getField = (fieldName) => {
            const target = String(fieldName || "").trim().toLowerCase();
            const field = fieldData.find(
                (item) => String(item?.name || "").trim().toLowerCase() === target
            );

            return String(field?.values?.[0] || "").trim();
        };

        const selectedJobCity =
            getField("aap_kis_city_mein_job_karna_chahte_hain?") ||
            getField("aap_kis_city_mein_job_karna_chahte_hain") ||
            getField("working_city") ||
            getField("city") ||
            getField("current_city");

        const leadData = {
            name: getField("full_name"),
            phone: getField("phone_number"),
            currentCity: getField("city") || selectedJobCity,
            workingCity: selectedJobCity,
            source: "FACEBOOK",
            facebookLeadId: response.data.id
        };

        console.log("Mapped Lead Data:", leadData);

        const lead = await workerleadService.createLead(leadData);

        console.log("Facebook Lead Saved:", lead);

        return res.sendStatus(200);



    } catch (error) {
        console.error(
            "Facebook Webhook Error:",
            error.response?.data || error.message
        );

        return res.sendStatus(500);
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

const hasAllLeadsAccessForUser = (user) =>
    hasUserPermission(user, [{ module: "workerLead", action: "allLeads" }]);

const getScheduledLeads = async (req, res) => {
    try {
        const canViewAllLeads = hasAllLeadsAccessForUser(req.user);
        const adminId = (!canViewAllLeads || req.query.onlyMine === "true") ? (req.user?.id || req.user?._id) : null;
        const leads = await workerleadService.findScheduledLeads(adminId);
        res.status(200).json({ success: true, data: leads });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
};

const updateWorkerStatus = async (req, res) => {
    try {
        const payload = { ...req.body };
        if (!payload.assignedHr && req.user?.role === "hr" && req.user?.id) {
            payload.assignedHr = req.user.id;
        }

        if (!payload.scheduledCallDateAndTime && (payload.scheduleTime || payload.scheduletime)) {
            payload.scheduledCallDateAndTime = payload.scheduleTime || payload.scheduletime;
        }

        const lead = await workerleadService.updateWorkerStatus(req.params.id, payload, req.user);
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
        const assignedHr = req.body.assignedHr || req.body.hrId || null;
        const remark = req.body.remark;
        const scheduledBy = req.user?.id || req.user?._id;
        const result = await workerleadService.schedulecall(req.params.id, scheduleTime, assignedHr, remark, scheduledBy);
        res.status(200).json({ success: true, message: "Lead scheduled successfully", data: result });
    } catch (error) {
        res.status(400).json({ success: false, error: error.message });
    }
};

const getWorkerLeadsbyRole = async (req, res) => {
    try {
        const { id, role } = req.user;
        const { page, limit, filterstatus, status, search, query, callStatus, startdate, enddate, filter } = req.query;
        console.log(startdate, enddate, filter, "the user role and id and filter");
        if (!id || !role) {

            return res.status(400).json({ success: false, error: "Unauthorized User" });
        }

        const effectiveStatus = filterstatus || status;
        const effectiveSearch = search || query;
        const dateRange = {
            today: filter === "today" || false,
            week: filter === "week" || false,
            month: filter === "month" || false,

            dateFrom: startdate || "",
            dateTo: enddate || ""
        }
        const hasAllLeadsAccess = hasAllLeadsAccessForUser(req.user);
        const leads = await workerleadService.getleadbyAdminRole({
            id,
            role,
            page,
            limit,
            filterstatus: effectiveStatus,
            search: effectiveSearch,
            callStatus,
            dateRange,
            hasAllLeadsAccess
        });
        if (!leads) {
            return res.status(404).json({ success: false, data: {}, message: "No Leads found" });
        }
        return res.status(200).json({ success: true, data: leads, message: "Leads fetched successfully" });
    } catch (error) {
        console.log(error);
        return res.status(500).json({ success: false, error: error.message });
    }
};

const updateleadStatusbyAdminRole = async (req, res) => {
    try {
        const { role, id } = req.user;
        const { statustoupdate, status, leadId, remarks, remark, callStatus, applink, scheduledCallDateAndTime, scheduleTime, scheduletime } = req.body;

        if (!role || !id) {
            return res.status(400).json({ success: false, error: "Unauthorized User" });
        }

        const effectiveStatus = statustoupdate || status;
        const effectiveRemarks = remarks || remark;
        const effectiveScheduleTime = scheduledCallDateAndTime || scheduleTime || scheduletime;

        const result = await workerleadService.updateleadStatusbyAdminRole({
            role,
            id,
            statustoupdate: effectiveStatus,
            leadId,
            remarks: effectiveRemarks,
            callStatus,
            applink,
            scheduledCallDateAndTime: effectiveScheduleTime
        });
        return res.status(200).json({ success: true, data: result, message: "Lead status updated successfully" });
    } catch (error) {
        return res.status(400).json({ success: false, error: error.message });
    }
};

const getleadCountByTheirRoleAndId = async (req, res) => {
    try {
        const targetId = req.query.id || req.params.id;
        if (!targetId) {
            return res.status(400).json({ success: false, error: "User ID is required" });
        }

        const {
            startDate,
            startdate,
            endDate,
            enddate,
            filter
        } = req.query;

        const effectiveStartDate = startDate || startdate;
        const effectiveEndDate = endDate || enddate;

        const isToday = filter === "today";
        const isWeek = filter === "week";
        const isMonth = filter === "month";
        const isYear = filter === "year";

        const result = await workerleadService.getleadCountByTheirRoleAndId({
            id: targetId,
            startDate: effectiveStartDate,
            endDate: effectiveEndDate,
            today: isToday,
            week: isWeek,
            month: isMonth,
            year: isYear
        });

        return res.status(200).json({
            success: true,
            data: result,
            message: "Lead count fetched successfully"
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            error: error.message
        });
    }
};

const getLeadsByStatusAndAdmin = async (req, res) => {
    try {
        const {
            status,
            id,
            adminId,
            filter,
            page,
            limit,
            startDate,
            startdate,
            endDate,
            enddate,
            search
        } = req.query;

        const targetId = id || adminId || req.params?.id;

        const result = await workerleadService.getLeadsByStatusAndAdmin({
            status,
            id: targetId,
            filter,
            startDate: startDate || startdate,
            endDate: endDate || enddate,
            page,
            limit,
            search
        });

        return res.status(200).json({
            success: true,
            data: result,
            message: "Leads fetched successfully"
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            error: error.message
        });
    }
};

const getLeadOnboardingHistory = async (req, res) => {
    try {
        const leadId = req.params.leadId || req.params.id || req.query.leadId;
        const history = await workerleadService.getLeadOnboardingHistory(leadId);
        return res.status(200).json({
            success: true,
            data: history,
            message: "Onboarding history fetched successfully"
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            error: error.message
        });
    }
};

const retryWorkerAppLinkWhatsapp = async (req, res) => {
    try {
        const leadId = req.params.id || req.params.leadId || req.body?.leadId;
        const applinkOverride = req.body?.applink || "";
        const result = await workerleadService.retryWorkerAppLinkWhatsapp(leadId, req.user, applinkOverride);

        return res.status(200).json({
            success: true,
            data: result.lead,
            whatsapp: result.whatsapp,
            message: result.whatsapp?.sent
                ? "Partner App WhatsApp message sent successfully"
                : `WhatsApp send failed: ${result.whatsapp?.error || "Unknown error"}`
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            error: error.message
        });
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
    scheduleCall,
    facebookWebhookVerification,
    facebookLeadWebhook,
    getWorkerLeadsbyRole,
    updateleadStatusbyAdminRole,
    getleadCountByTheirRoleAndId,
    getLeadsByStatusAndAdmin,
    getLeadOnboardingHistory,
    retryWorkerAppLinkWhatsapp
};