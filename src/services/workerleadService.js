const workerleadRepo = require('../repository/workerleadRepo');
const workerRepository = require('../repository/workerRepository');
const { generateSecureOtp, hashOtp, verifyOtp: verifyHashedOtp } = require('../utils/jenratesixdigitOtp');
const sendOtpThroughWhatsapp = require('../utils/sendOtpThroughWhatsapp');
const sendCallScheduledWhatsapp = require('../utils/sendCallScheduledWhatsapp');
const { sendWorkerAppLinkWhatsapp } = require('../utils/sendWorkerAppLinkWhatsapp');
const triggerScheduleCallNotification = require('../utils/triggerScheduleCallNotification');
const validateScheduleTime = require('../utils/validateScheduleTime');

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
    if (leadData.facebookLeadId) {
        const isfacebookLeadExist = await workerleadRepo.getLeadByFacebookLeadId(leadData.facebookLeadId);
        if (isfacebookLeadExist) {
            throw new Error("Lead already exist with this facebook lead id");
        }
    }
    const isleadExist = await workerleadRepo.getLeadByPhone(leadData.phone);
    if (isleadExist) {
        return await workerleadRepo.updateLeadByPhone(leadData.phone, leadData);
    } else {
        return await workerleadRepo.createLead(leadData);
    }
};

const getAllLeads = async (search, page = 1, limit = 10, status, callStatus, assignedHr) => {
    return await workerleadRepo.getAllLeads(search, page, limit, status, callStatus, assignedHr);
};

const getLeadById = async (id) => {
    return await workerleadRepo.getLeadById(id);
};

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
    // 1. Check ID exists
    if (!id) {
        throw new Error("Lead ID is required");
    }

    // 2. Check if the lead exists
    const isleadExist = await workerleadRepo.getLeadById(id);
    if (!isleadExist) {
        throw new Error("No record found for this ID");
    }

    const validStatuses = ["APPLIED", "call_attempt", "SCHEDULED", "READY_TO_WORK", "verified", "NOT_RELEVANT"];
    const validCallStatuses = ["PENDING", "NOT_CONNECT", "WRONG_NUMBER", "NOT_ANSWER", "CONNECT"];

    // 3. Validate individual status and callStatus if provided
    if (data.status !== undefined && !validStatuses.includes(data.status)) {
        throw new Error(`Invalid status: ${data.status}. Must be one of: ${validStatuses.join(", ")}`);
    }

    if (data.callStatus !== undefined && !validCallStatuses.includes(data.callStatus)) {
        throw new Error(`Invalid call status: ${data.callStatus}. Must be one of: ${validCallStatuses.join(", ")}`);
    }

    // Determine effective values (provided in payload, or fallback to current database value)
    const effectiveStatus = data.status !== undefined ? data.status : isleadExist.status;
    const effectiveCallStatus = data.callStatus !== undefined ? data.callStatus : isleadExist.callStatus;

    // 4. Business rule validations across status & callStatus
    // SCHEDULED: call status can be NOT_CONNECT, NOT_ANSWER, or CONNECT
    if (effectiveStatus === "SCHEDULED") {
        const scheduledAllowedCallStatuses = ["NOT_CONNECT", "NOT_ANSWER", "CONNECT"];
        if (!scheduledAllowedCallStatuses.includes(effectiveCallStatus)) {
            throw new Error(`Invalid call status for SCHEDULED: ${effectiveCallStatus}. Must be one of: ${scheduledAllowedCallStatuses.join(", ")}`);
        }
    }

    // NOT_RELEVANT: call status must be CONNECT or WRONG_NUMBER
    if (effectiveStatus === "NOT_RELEVANT") {
        const notRelevantAllowedCallStatuses = ["CONNECT", "WRONG_NUMBER"];
        if (!notRelevantAllowedCallStatuses.includes(effectiveCallStatus)) {
            throw new Error(`Invalid call status for NOT_RELEVANT: ${effectiveCallStatus}. Must be CONNECT or WRONG_NUMBER`);
        }
    }

    // call_attempt: call status can be NOT_CONNECT, NOT_ANSWER, CONNECT, or WRONG_NUMBER
    if (effectiveStatus === "call_attempt") {
        const callAttemptAllowed = ["NOT_CONNECT", "NOT_ANSWER", "CONNECT", "WRONG_NUMBER"];
        if (!callAttemptAllowed.includes(effectiveCallStatus)) {
            throw new Error(`Invalid call status for call_attempt: ${effectiveCallStatus}. Must be one of: ${callAttemptAllowed.join(", ")}`);
        }
    }

    // verified: call status must be CONNECT and existing status must be READY_TO_WORK
    if (data.status === "verified") {
        if (effectiveCallStatus !== "CONNECT") {
            throw new Error(`Invalid call status for verified: ${effectiveCallStatus}. Must be CONNECT`);
        }
        if (isleadExist.status !== "READY_TO_WORK") {
            throw new Error(`Cannot verify lead: Current status must be READY_TO_WORK (current: ${isleadExist.status})`);
        }
    }

    // 5. Build update payload
    const updatePayload = {};

    if (data.status !== undefined) {
        updatePayload.status = data.status;
    }
    if (data.callStatus !== undefined) {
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

    // Lead profile updates if provided
    if (data.name !== undefined) updatePayload.name = data.name;
    if (data.phone !== undefined) updatePayload.phone = data.phone;
    if (data.currentCity !== undefined) updatePayload.currentCity = data.currentCity;
    if (data.workingCity !== undefined) updatePayload.workingCity = data.workingCity;
    if (data.applyForPosition !== undefined) updatePayload.applyForPosition = data.applyForPosition;
    if (data.experienceType !== undefined) updatePayload.experienceType = data.experienceType;
    if (data.experienceYears !== undefined) updatePayload.experienceYears = data.experienceYears;
    if (data.gender !== undefined) updatePayload.gender = data.gender;

    const scheduleTime = data.scheduledCallDateAndTime || data.scheduleTime || data.scheduletime;
    if (scheduleTime) {
        updatePayload.scheduledCallDateAndTime = validateScheduleTime(scheduleTime);
    }

    const updatedLead = await workerleadRepo.updateLead(id, updatePayload);

    // 6. If status is READY_TO_WORK, send app link to worker's WhatsApp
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

    // 7. If status is SCHEDULED and callStatus is CONNECT, trigger schedule call notification
    const effectiveScheduleTime = updatePayload.scheduledCallDateAndTime || isleadExist.scheduledCallDateAndTime;
    if (
        (effectiveStatus === "SCHEDULED" || updatePayload.status === "SCHEDULED") &&
        effectiveCallStatus === "CONNECT" &&
        effectiveScheduleTime
    ) {
        triggerScheduleCallNotification(updatedLead || isleadExist, effectiveScheduleTime).catch((err) => {
            console.error("[WhatsApp] Error sending Call Scheduled notification on status update:", err.message);
        });

        // If scheduled time is due now, emit socket alert immediately
        if (new Date(effectiveScheduleTime) <= new Date()) {
            emitScheduledLeadDueAlert(updatedLead || isleadExist);
        }
    }

    return updatedLead;
};

const emitScheduledLeadDueAlert = (lead) => {
    try {
        const { getIo } = require("../utils/socket");
        const io = getIo();
        if (!io || !lead) return;

        const hrId = lead?.assignedHr?._id?.toString() || (typeof lead?.assignedHr === "string" ? lead?.assignedHr : null);
        const alertData = [{
            message: "Scheduled lead call is due now!",
            leadId: lead._id,
            hrId: hrId,
            hrName: lead?.assignedHr?.name || "HR Team",
            status: lead?.status,
            callStatus: lead?.callStatus,
            workername: lead?.name,
            phoneNumber: lead?.phone,
            scheduleDateTime: lead?.scheduledCallDateAndTime
        }];

        if (hrId) {
            io.to(hrId).emit('find_Sceduled_Leads', alertData);
        }
        io.to("admin_room").emit('find_Sceduled_Leads', alertData);
        io.emit('find_Sceduled_Leads', alertData);
    } catch (err) {
        // Socket may not be initialized or silent
    }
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

    const validatedDate = validateScheduleTime(scheduletime);

    const updatePayload = {
        scheduledCallDateAndTime: validatedDate,
        status: "SCHEDULED",
        callStatus: "CONNECT"
    };

    if (assignedHr) {
        updatePayload.assignedHr = assignedHr;
    }
    if (remark) {
        updatePayload.remark = remark;
    }

    const updateLead = await workerleadRepo.updateLead(id, updatePayload);

    if (updateLead) {
        // Trigger Call Scheduled notification via utility
        triggerScheduleCallNotification(updateLead, scheduletime).catch((err) => {
            console.error("[WhatsApp] Error sending Call Scheduled WhatsApp message:", err.message);
        });

        // If scheduled time is due now, emit socket alert immediately
        if (new Date(validatedDate) <= new Date()) {
            emitScheduledLeadDueAlert(updateLead);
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
