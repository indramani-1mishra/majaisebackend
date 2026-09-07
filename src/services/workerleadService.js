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
    const updatedLead = await workerleadRepo.updateLeadByPhone(leadData.phone, leadData);
    return updatedLead;
};

const getAllLeads = async (search, page = 1, limit = 10, status, assignedHr) => {
    return await workerleadRepo.getAllLeads(search, page, limit, status, assignedHr);
};

const getLeadById = async (id) => {
    return await workerleadRepo.getLeadById(id);
};

const updateLead = async (id, leadData) => {

    const isleadExist = await workerleadRepo.getLeadById(id);
    if (!isleadExist) {
        throw new Error("No record found for this ID");
    }
    return await workerleadRepo.updateLead(id, leadData);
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

const schedulecall = async (id, scheduletime, assignedHr) => {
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
    if (isleadExist.callStatus === "SCHEDULED") {
        throw new Error("This lead is already scheduled");
    }

    const updatePayload = {
        scheduledCallDateAndTime: new Date(scheduletime),
        callStatus: "SCHEDULED"
    };

    if (assignedHr) {
        updatePayload.assignedHr = assignedHr;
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

module.exports = {
    sendOtp,
    verifyOtp,
    createLead,
    getAllLeads,
    getLeadById,
    updateLead,
    deleteLead,
    findScheduledLeads,
    schedulecall
};
