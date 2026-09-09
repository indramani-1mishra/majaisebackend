const workerleadRepo = require('../repository/workerleadRepo');
const workerRepository = require('../repository/workerRepository');
const { generateSecureOtp, hashOtp, verifyOtp: verifyHashedOtp } = require('../utils/jenratesixdigitOtp');
const sendOtpThroughWhatsapp = require('../utils/sendOtpThroughWhatsapp');
const sendCallScheduledWhatsapp = require('../utils/sendCallScheduledWhatsapp');
const sendOtp = async (phone) => {
    if (!phone) {
        throw new Error("Phone number is required");
    }
    const phoneRegex = /^[6-9]\d{9}$/;
    if (!phoneRegex.test(phone)) {
        throw new Error("Invalid phone number");
    }

    const isWorkerExist = await workerRepository.findWorkerByPhone(phone);
    if (isWorkerExist) {
        throw new Error("Worker with this phone number already exists");
    }

    const lead = await workerleadRepo.getLeadByPhone(phone);
    if (!lead) {
        await workerleadRepo.createLead({ phone, name: "Applicant" });
    }

    const otp = generateSecureOtp();
    await sendOtpThroughWhatsapp(phone, otp);
    const hashedOtp = hashOtp(otp);

    return await workerleadRepo.updateLeadByPhone(phone, {
        otp: hashedOtp,
        phoneVerified: false,
        otpSentAt: new Date(),
        expireAt: new Date(Date.now() + 10 * 60 * 1000)
    });
};

const verifyOtp = async (phone, otp) => {
    const lead = await workerleadRepo.getLeadByPhone(phone);
    if (!lead) {
        throw new Error("No record found for this number");
    }

    if (!lead.expireAt || new Date(lead.expireAt) < new Date()) {
        throw new Error("OTP expired");
    }

    const isOtpMatch = verifyHashedOtp(otp, lead.otp);
    if (!isOtpMatch) {
        throw new Error("Invalid OTP");
    }

    await workerleadRepo.updateLeadByPhone(phone, {
        phoneVerified: true,
        otp: "",
        otpSentAt: null,
        expireAt: null
    });

    return true;
};

const createLead = async (leadData) => {
    if (!leadData.phone) {
        throw new Error("Phone number is required");
    }

    const isleadExist = await workerleadRepo.getLeadByPhone(leadData.phone);
    if (!isleadExist) {
        throw new Error("No application record found for this number. Please verify your phone number via OTP first.");
    }

    if (!isleadExist.phoneVerified) {
        throw new Error("Phone number is not verified. Please verify your phone number via OTP first.");
    }

    return await workerleadRepo.updateLeadByPhone(leadData.phone, leadData);
};

const getAllLeads = async (search, page = 1, limit = 10, status, callStatus, assignedHr) => {
    return await workerleadRepo.getAllLeads(search, page, limit, status, callStatus, assignedHr);
};

const getLeadById = async (id) => {
    return await workerleadRepo.getLeadById(id);
};

const { sendWorkerAppLinkWhatsapp } = require('../utils/sendWorkerAppLinkWhatsapp');

const updateLead = async (id, leadData) => {
    const isleadExist = await workerleadRepo.getLeadById(id);
    if (!isleadExist) {
        throw new Error("No record found for this ID");
    }

    const updatedLead = await workerleadRepo.updateLead(id, leadData);

    // If status updated to READY_TO_WORK, send WhatsApp app link
    if (leadData.status === "READY_TO_WORK" && isleadExist.status !== "READY_TO_WORK") {
        const targetPhone = updatedLead?.phone || isleadExist.phone;
        const targetName = updatedLead?.name || isleadExist.name || "Partner";
        const appLink = updatedLead?.applink || isleadExist.applink || "https://play.google.com/store/apps/details?id=com.safehandlifecare.partner";

        if (targetPhone) {
            sendWorkerAppLinkWhatsapp(targetPhone, targetName, appLink).catch((err) => {
                console.error("[WhatsApp] Error sending app link on updateLead:", err.message);
            });
        }
    }

    return updatedLead;
};

const updateWorkerStatus = async (id, data = {}) => {
    if (!id) {
        throw new Error("Lead ID is required");
    }

    const isleadExist = await workerleadRepo.getLeadById(id);
    if (!isleadExist) {
        throw new Error("No record found for this ID");
    }

    const updatePayload = {};

    // Validate and set Lead Status
    if (data.status) {
        const validStatuses = ["APPLIED", "IN_PROGRESS", "READY_TO_WORK", "NOT_RELEVANT"];
        if (!validStatuses.includes(data.status)) {
            throw new Error(`Invalid lead status: ${data.status}. Must be one of: ${validStatuses.join(", ")}`);
        }
        updatePayload.status = data.status;
    }

    // Validate and set Call Status
    if (data.callStatus) {
        const validCallStatuses = ["PENDING", "NOT_CONNECT", "NOT_ANSWER", "CONNECT", "SCHEDULED"];
        if (!validCallStatuses.includes(data.callStatus)) {
            throw new Error(`Invalid call status: ${data.callStatus}. Must be one of: ${validCallStatuses.join(", ")}`);
        }
        updatePayload.callStatus = data.callStatus;
    }

    if (data.remark !== undefined) {
        updatePayload.remark = data.remark;
    }

    if (data.assignedHr) {
        updatePayload.assignedHr = data.assignedHr;
    }

    if (data.applink) {
        updatePayload.applink = data.applink;
    }

    if (data.scheduledCallDateAndTime) {
        updatePayload.scheduledCallDateAndTime = new Date(data.scheduledCallDateAndTime);
    }

    const updatedLead = await workerleadRepo.updateLead(id, updatePayload);

    // If status is READY_TO_WORK, send app link to worker's WhatsApp
    if (updatePayload.status === "READY_TO_WORK") {
        const targetPhone = updatedLead?.phone || isleadExist.phone;
        const targetName = updatedLead?.name || isleadExist.name || "Partner";
        const appLink = updatePayload.applink || updatedLead?.applink || isleadExist.applink || "https://play.google.com/store/apps/details?id=com.safehandlifecare.partner";

        if (targetPhone) {
            console.log(`[WhatsApp] Triggering Ready-To-Work app link for ${targetName} (${targetPhone}) with link: ${appLink}`);
            sendWorkerAppLinkWhatsapp(targetPhone, targetName, appLink).catch((err) => {
                console.error("[WhatsApp] Error sending Ready-to-Work app link:", err.message);
            });
        }
    }

    return updatedLead;
};

const deleteLead = async (id) => {
    const lead = await workerleadRepo.getLeadById(id);
    if (!lead) {
        throw new Error("No record found for this ID");
    }
    return await workerleadRepo.deleteLead(id);
};

const findScheduledLeads = async () => {
    return await workerleadRepo.findScheduledLeads();
};

const schedulecall = async (id, scheduletime, assignedHr, remark) => {
    if (!id) {
        throw new Error("Lead ID is required");
    }
    if (!scheduletime) {
        throw new Error("Schedule time is required");
    }
    const isleadExist = await workerleadRepo.getLeadById(id);
    if (!isleadExist) {
        throw new Error("No record found for this ID");
    }

    const updatePayload = {
        scheduledCallDateAndTime: new Date(scheduletime),
        callStatus: "SCHEDULED"
    };

    if (assignedHr) {
        updatePayload.assignedHr = assignedHr;
    }
    if (remark) {
        updatePayload.remark = remark;
    }

    const updateLead = await workerleadRepo.updateLead(id, updatePayload);

    if (updateLead) {
        const targetPhone = updateLead.phone || isleadExist.phone;
        const targetName = updateLead.name || isleadExist.name || "Partner";
        const hrContact = updateLead.assignedHr?.phone || isleadExist.assignedHr?.phone || "our helpline";
        const hrName = updateLead.assignedHr?.name || isleadExist.assignedHr?.name || "HR Team";
        const formattedTime = new Date(scheduletime).toLocaleString("en-IN", {
            dateStyle: "medium",
            timeStyle: "short",
        });

        console.log(`Hello ${targetName} (${targetPhone}), your call is scheduled at ${formattedTime} with ${hrName}. If you have time to call then call us at ${hrContact}`);

        // Send WhatsApp notification to worker
        if (targetPhone) {
            sendCallScheduledWhatsapp(targetPhone, targetName, formattedTime, hrName, hrContact).catch((err) => {
                console.error("[WhatsApp] Error sending Call Scheduled WhatsApp message:", err.message);
            });
        }

        return updateLead;
    } else {
        throw new Error("Failed to schedule lead");
    }
};

const findworkerwithStutusCallSchedule = async () => {
    return await workerleadRepo.findScheduledLeads();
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
    findScheduledLeads,
    schedulecall
};
