const workerleadService = require('../services/workerleadService');
const { FACEBOOK_VERIFY_TOKEN, FACEBOOK_ACCESS_TOKEN } = require('../config/serverConfig');
const axios = require('axios');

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

        const fieldData = response.data.field_data;

        const getField = (fieldName) => {
            const field = fieldData.find(
                (item) => item.name === fieldName
            );

            return field?.values?.[0] || "";
        };

        const leadData = {
            name: getField("full_name"),
            phone: getField("phone_number"),
            currentCity: getField("city"),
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

        if (!payload.scheduledCallDateAndTime && (payload.scheduleTime || payload.scheduletime)) {
            payload.scheduledCallDateAndTime = payload.scheduleTime || payload.scheduletime;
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
    scheduleCall,
    facebookWebhookVerification,
    facebookLeadWebhook
};