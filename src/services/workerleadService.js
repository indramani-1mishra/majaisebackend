const workerleadRepo = require('../repository/workerleadRepo');
const workerRepository = require('../repository/workerRepository');
const { generateSecureOtp, hashOtp, verifyOtp: verifyHashedOtp } = require('../utils/jenratesixdigitOtp');
const sendOtpThroughWhatsapp = require('../utils/sendOtpThroughWhatsapp');
const sendCallScheduledWhatsapp = require('../utils/sendCallScheduledWhatsapp');
const { sendWorkerAppLinkWhatsapp } = require('../utils/sendWorkerAppLinkWhatsapp');
const triggerScheduleCallNotification = require('../utils/triggerScheduleCallNotification');
const validateScheduleTime = require('../utils/validateScheduleTime');
const { findnextAvailableStaff, findAvailableStaffByCity, findNextAvailableJrStaff } = require('../utils/findHrID');
const leadcounterRepo = require('../repository/leadcounterrepo');
const adminRepo = require('../repository/adminrepository');
const { SHOW_ROLE_PERMISSIONS, workerLeadControlByRole, typeOfAdmin, workerLeaControlDate, UPDATE_ROLE_PERMISSIONS } = require('../config/workerleadpermisson');
const { Types } = require('mongoose');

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
    // console.log("lead come to services layer ...");
    if (!leadData.phone) {
        throw new Error("Phone number is required");
    }
    if (leadData?.facebookLeadId) {
        const isfacebookLeadExist = await workerleadRepo.getLeadByFacebookLeadId(leadData.facebookLeadId);
        // in early i have to update this add the logic  which update the lead status to applied second time which already have in our records 
        if (isfacebookLeadExist) {
            throw new Error("Lead already exist with this facebook lead id");
        }
    }
    //console.log("lead have phone  ...");
    const isleadExist = await workerleadRepo.getLeadByPhone(leadData.phone);
    if (isleadExist) {
        // console.log("lead come to check the lead part");
        // in future i have to update this logic which update lead status to applied second time which already have in our records 
        return await workerleadRepo.updateLeadByPhone(leadData.phone, leadData);
    } else {
        //  console.log("lead come to check the else part ");
        // Previous global round-robin assignment (preserved for reference):
        // const assignedStaff = await findnextAvailableStaff();
        const leadCity = String(leadData.workingCity || leadData.currentCity || "").trim();
        const assignedStaff = await findAvailableStaffByCity(leadCity);
        const assignedStaffAt = new Date();
        console.log("assigne hr" + assignedStaff);
        if (assignedStaff === "NO STAFF AVAILABLE") {
            return await workerleadRepo.createLead(leadData);
        } else {
            const updateLeadData = { ...leadData, assignedStaff, assignedStaffAt, activeRole: "staff" };
            const res = await workerleadRepo.createLead(updateLeadData);
            await leadcounterRepo.incrementCounter('staff');
            return res;
        }

    }
};

const getAllLeads = async (search, page = 1, limit = 10, status, callStatus, assignedStaff) => {
    return await workerleadRepo.getAllLeads(search, page, limit, status, callStatus, assignedStaff);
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

const updateWorkerStatus = async (id, data = {}, user = null) => {
    // 1. Check ID exists
    if (!id) {
        throw new Error("Lead ID is required");
    }
    //console.log("id", id, "data", data, "user", user);
    // 2. Check if the lead exists
    const isleadExist = await workerleadRepo.getLeadById(id);
    if (!isleadExist) {
        throw new Error("No record found for this ID");
    }
    console.log("isleadExist", isleadExist);
    // Role-based permission check if user context is provided
    if (user && user.role) {
        const normalizedRole = typeof user.role === "string" ? user.role.toLowerCase().trim() : "";
        if (normalizedRole !== "admin" && data.status !== undefined) {
            const allowed = UPDATE_ROLE_PERMISSIONS[normalizedRole];
            if (allowed && !allowed.includes(data.status)) {
                throw new Error(`You are not allowed to update status to ${data.status} as a ${normalizedRole}`);
            }

            // Ownership check: Non-admins can only update leads assigned to them
            const controlRole = workerLeadControlByRole[normalizedRole];
            const callerIdStr = (user.id || user._id)?.toString();
            console.log("callerIdStr ", callerIdStr, "isleadExist ", isleadExist[controlRole]?.toString(), "controlRole", controlRole);
            if (controlRole && callerIdStr && isleadExist[controlRole]?.toString() !== callerIdStr) {
                throw new Error("You are not authorized to update this lead as it is not assigned to you");
            }
        }
    }

    const validStatuses = ["APPLIED", "call_attempt", "SCHEDULED", "READY_TO_WORK", "verified", "NOT_RELEVANT", "jrLabel", "stafflabel"];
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
    if (data.applink) {
        updatePayload.applink = data.applink;
    }

    // Role-specific workflow status transitions
    if (data.status === "jrLabel") {
        const supervisingStaffId = isleadExist.assignedStaff || (user?.role === "staff" ? (user.id || user._id) : null);
        if (!supervisingStaffId) {
            throw new Error("This lead must have an assigned staff member before assigning to junior staff");
        }

        const jrstaffId = await findNextAvailableJrStaff(supervisingStaffId);
        if (!jrstaffId || jrstaffId === "NO STAFF AVAILABLE" || !Types.ObjectId.isValid(jrstaffId)) {
            throw new Error("No junior staff available");
        }
        updatePayload.assignedJrStaff = new Types.ObjectId(jrstaffId);
        updatePayload.assignedJrStaffAt = new Date();
        updatePayload.activeRole = "jrstaff";

        await leadcounterRepo.incrementCounter("jrstaff");
    }

    if (data.status === "stafflabel") {
        const staffId = isleadExist?.assignedStaff;
        if (!staffId) {
            throw new Error("This lead does not have any assigned staff");
        }
        updatePayload.assignedStaff = staffId;
        updatePayload.assignedStaffAt = new Date();
        updatePayload.activeRole = "staff";
    }

    if (data.status === "READY_TO_WORK") {
        if (isleadExist.assignedStaff) {
            const hrInfo = await adminRepo.findHridbyStaffId(isleadExist.assignedStaff);
            if (hrInfo && hrInfo._id) {
                updatePayload.assignedHr = hrInfo._id;
                updatePayload.assignedHrAt = new Date();
                updatePayload.activeRole = "hr";
            }
        } else if (data.assignedHr) {
            updatePayload.assignedHr = data.assignedHr;
        }
    } else if (data.assignedHr) {
        updatePayload.assignedHr = data.assignedHr;
    }

    // Audit trail (statusHistory)
    if (data.status !== undefined && data.status !== isleadExist.status) {
        const statusHistory = Array.isArray(isleadExist.statusHistory) ? isleadExist.statusHistory : [];
        updatePayload.statusHistory = [
            ...statusHistory,
            {
                fromStatus: isleadExist.status || "UNKNOWN",
                toStatus: data.status,
                changedBy: user ? (user.id || user._id) : null,
                changedRole: user?.role || "admin",
                timestamp: new Date()
            }
        ];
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
        if (user && (user.id || user._id)) {
            updatePayload.scheduledBy = user.id || user._id;
        }
    } else if (effectiveStatus === "SCHEDULED" || data.status === "SCHEDULED") {
        if (user && (user.id || user._id)) {
            updatePayload.scheduledBy = user.id || user._id;
        }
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
        console.log('updatepayload', updatePayload.status);
        console.log("callStatus", effectiveCallStatus);
        console.log("effectiveScheduleTime", effectiveScheduleTime);
        console.log("effectiveStatus", effectiveStatus);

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

        const targetAdminId = lead?.scheduledBy?._id?.toString()
            || (typeof lead?.scheduledBy === "string" ? lead?.scheduledBy : null);

        if (!targetAdminId) return;

        const targetAdminName = lead?.scheduledBy?.name || "Admin";

        const alertData = [{
            message: "Scheduled lead call is due now!",
            leadId: lead._id,
            hrId: targetAdminId,
            hrName: targetAdminName,
            status: lead?.status,
            callStatus: lead?.callStatus,
            workername: lead?.name,
            phoneNumber: lead?.phone,
            scheduleDateTime: lead?.scheduledCallDateAndTime
        }];

        if (targetAdminId) {
            io.to(targetAdminId).emit('find_Sceduled_Leads', alertData);
        }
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

const findScheduledLeads = async (adminId) => {
    return await workerleadRepo.findScheduledLeads(adminId);
};

const schedulecall = async (id, scheduletime, assignedHr, remark, scheduledBy) => {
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

    if (scheduledBy) {
        updatePayload.scheduledBy = scheduledBy;
    }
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

const getleadbyAdminRole = async (data) => {
    const { role, id, page = 1, limit = 10, filterstatus, search, callStatus, dateRange, hasAllLeadsAccess = false } = data;
    let { dateFrom, dateTo, today, month, week } = dateRange || {};

    if (!role) {
        throw new Error("Role is required");
    }
    const normalizedRole = typeof role === "string" ? role.toLowerCase() : "";
    if (!typeOfAdmin.includes(normalizedRole)) {
        throw new Error("Invalid role");
    }
    if (dateFrom && dateTo) {
        dateFrom = new Date(dateFrom);
        dateTo = new Date(dateTo);
        if (dateFrom > dateTo) {
            throw new Error("Date From should be less than Date To");
        }
    }
    if (today) {
        dateFrom = new Date().setHours(0, 0, 0, 0);
        dateTo = new Date().setHours(23, 59, 59, 999);
    }
    if (month) {
        dateFrom = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        dateTo = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0);
    }
    if (week) {
        dateFrom = new Date(new Date().setDate(new Date().getDate() - 7));
        dateTo = new Date();
    }

    const canViewAllLeads = normalizedRole === "admin" || Boolean(hasAllLeadsAccess);
    const findallowStatus = canViewAllLeads ? null : SHOW_ROLE_PERMISSIONS[normalizedRole];

    if (filterstatus && findallowStatus && !findallowStatus.includes(filterstatus) && !canViewAllLeads) {
        throw new Error(`You are not allowed to access this API because you are ${normalizedRole}`);
    }
    const adminObjectId = Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : null;
    if (!adminObjectId) {
        throw new Error(`Invalid admin ID: ${id}`);
    }
    const findallowLeads = await workerleadRepo.findLeadsByStatus(
        findallowStatus,
        workerLeadControlByRole[normalizedRole],
        adminObjectId,
        normalizedRole,
        page,
        limit,
        filterstatus,
        search,
        callStatus,
        dateFrom,
        dateTo,
        canViewAllLeads
    );

    const allStatuses = ["APPLIED", "call_attempt", "SCHEDULED", "READY_TO_WORK", "verified", "jrLabel", "stafflabel", "NOT_RELEVANT"];

    const allowedShowStatuses = canViewAllLeads
        ? allStatuses
        : (SHOW_ROLE_PERMISSIONS[normalizedRole] || []);

    const allowedUpdateStatuses = normalizedRole === "admin"
        ? allStatuses
        : (UPDATE_ROLE_PERMISSIONS[normalizedRole] || []);

    return {
        ...findallowLeads,
        allowedShowStatuses,
        allowedUpdateStatuses,
        hasAllLeadsAccess: canViewAllLeads
    };

};

const updateleadStatusbyAdminRole = async (data) => {
    const { role, id, statustoupdate, leadId, remarks } = data;
    console.log("role", role, "id", id, "statustoupdate", statustoupdate, "leadId", leadId, "remarks", remarks);
    if (!role) {
        throw new Error("Role is required");
    }
    if (!id) {
        throw new Error("Admin/Staff ID is required");
    }
    if (!leadId || !Types.ObjectId.isValid(leadId)) {
        throw new Error("Lead ID is required or Invalid");
    }
    if (!statustoupdate) {
        throw new Error("Status to update is required");
    }
    const adminObjectId = Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : null;
    if (!adminObjectId) {
        throw new Error(`Invalid admin ID: ${id}`);
    }
    const normalizedRole = typeof role === "string" ? role.toLowerCase().trim() : "";
    if (!typeOfAdmin.includes(normalizedRole)) {
        throw new Error("Invalid role");
    }

    const findallowStatus = UPDATE_ROLE_PERMISSIONS[normalizedRole];
    console.log("findallowStatus", findallowStatus);
    if (findallowStatus === undefined && normalizedRole !== "admin") {
        throw new Error(`You are not allowed to access this API because you are ${normalizedRole}`);
    }
    if (statustoupdate && findallowStatus && !findallowStatus.includes(statustoupdate) && normalizedRole !== "admin") {
        throw new Error(`You are not allowed to access this API because you are ${normalizedRole}`);
    }

    let isleadExist = await workerleadRepo.getLeadById(leadId);
    if (!isleadExist) {
        throw new Error("Lead not found");
    }

    // Ownership check: Non-admins can only update leads assigned to them
    if (normalizedRole !== "admin") {
        const controlRole = workerLeadControlByRole[normalizedRole];
        if (controlRole && isleadExist[controlRole]?._id?.toString() !== adminObjectId.toString()) {
            console.log("controlRole", controlRole, "isleadExist", isleadExist[controlRole]?._id?.toString(), "adminObjectId", adminObjectId.toString());
            throw new Error("You are not authorized to update this lead as it is not assigned to you");
        }
    }

    const updatePayload = {
        status: statustoupdate,
    };

    if (data.callStatus !== undefined) {
        updatePayload.callStatus = data.callStatus;
    }

    if (data.applink !== undefined) {
        updatePayload.applink = data.applink;
    }

    const scheduleTime = data.scheduledCallDateAndTime || data.scheduleTime || data.scheduletime;
    if (scheduleTime) {
        updatePayload.scheduledCallDateAndTime = validateScheduleTime(scheduleTime);
        updatePayload.scheduledBy = adminObjectId;
    } else if (statustoupdate === "SCHEDULED") {
        updatePayload.scheduledBy = adminObjectId;
    }

    if (statustoupdate === "jrLabel") {
        const supervisingStaffId = isleadExist.assignedStaff || (normalizedRole === "staff" ? adminObjectId : null);
        if (!supervisingStaffId) {
            throw new Error("This lead must have an assigned staff member before assigning to junior staff");
        }

        const jrstaffId = await findNextAvailableJrStaff(supervisingStaffId);

        if (!jrstaffId || jrstaffId === "NO STAFF AVAILABLE" || !Types.ObjectId.isValid(jrstaffId)) {
            throw new Error("No staff available");
        }
        updatePayload.assignedJrStaff = new Types.ObjectId(jrstaffId);
        updatePayload.assignedJrStaffAt = new Date();
        updatePayload.activeRole = "jrstaff";

        await leadcounterRepo.incrementCounter("jrstaff");
    }

    if (statustoupdate === "stafflabel") {
        const staffId = isleadExist?.assignedStaff;
        if (!staffId) {
            throw new Error("This lead does not have any assigned staff");
        }
        updatePayload.assignedStaff = staffId;
        updatePayload.assignedStaffAt = new Date();
        updatePayload.activeRole = "staff";
    }

    /** if (statustoupdate === "READY_TO_WORK") {
        if (!isleadExist.assignedStaff) {
            throw new Error("This lead does not have any assigned staff to determine the HR");
        }
        const hrId = await adminRepo.findHridbyStaffId(isleadExist.assignedStaff);
        if (!hrId || !hrId._id) {
            throw new Error("No HR found for this staff");
        }
        updatePayload.assignedHr = hrId._id;
        updatePayload.assignedHrAt = new Date();
        updatePayload.activeRole = "hr";
    } */

    if (remarks && typeof remarks === "string" && remarks.trim()) {
        updatePayload.remark = remarks.trim();
    }

    const statusHistory = Array.isArray(isleadExist.statusHistory) ? isleadExist.statusHistory : [];
    updatePayload.statusHistory = [
        ...statusHistory,
        {
            fromStatus: isleadExist.status || "UNKNOWN",
            toStatus: statustoupdate,
            changedBy: adminObjectId,
            changedRole: normalizedRole,
            timestamp: new Date()
        }
    ];

    const updateLead = await workerleadRepo.updateLead(leadId, updatePayload);

    // If status is READY_TO_WORK, send app link to worker's WhatsApp
    if (statustoupdate === "READY_TO_WORK") {
        const targetPhone = updateLead?.phone || isleadExist.phone;
        const targetName = updateLead?.name || isleadExist.name || "Partner";
        const appLink = data.applink || updateLead?.applink || isleadExist.applink || "https://play.google.com/store/apps/details?id=com.safehandlifecare.partner";

        if (targetPhone) {
            console.log(`[WhatsApp] Triggering Ready-To-Work app link for ${targetName} (${targetPhone}) with link: ${appLink}`);
            sendWorkerAppLinkWhatsapp(targetPhone, targetName, appLink).catch((err) => {
                console.error("[WhatsApp] Error sending Ready-to-Work app link:", err.message);
            });
        }
    }

    // If status is SCHEDULED and callStatus is CONNECT, trigger schedule call notification
    const effectiveScheduleTime = updatePayload.scheduledCallDateAndTime || isleadExist.scheduledCallDateAndTime;
    const effectiveCallStatus = updatePayload.callStatus || isleadExist.callStatus;
    if (
        (statustoupdate === "SCHEDULED") &&
        effectiveCallStatus === "CONNECT" &&
        effectiveScheduleTime
    ) {


        triggerScheduleCallNotification(updateLead || isleadExist, effectiveScheduleTime).catch((err) => {
            console.error("[WhatsApp] Error sending Call Scheduled notification on status update:", err.message);
        });

        if (new Date(effectiveScheduleTime) <= new Date()) {
            emitScheduledLeadDueAlert(updateLead || isleadExist);
        }
    }

    return updateLead;
};


const getleadCountByTheirRoleAndId = async (data = {}) => {
    const {
        id,
        startDate,
        endDate,
        today,
        month,
        week,
        year
    } = data;

    if (!id) {
        throw new Error("ID is required");
    }

    if (!Types.ObjectId.isValid(id)) {
        throw new Error("Invalid ID");
    }

    const adminObjectId = new Types.ObjectId(id);

    const adminObj = await adminRepo.getAdminById(id);
    if (!adminObj) {
        throw new Error("Admin not found");
    }

    if (!adminObj.role) {
        throw new Error("Admin role not found");
    }

    const normalizedRole = String(adminObj.role).trim().toLowerCase();

    const roleToControl = workerLeadControlByRole[normalizedRole];
    if (roleToControl === undefined) {
        throw new Error(`Invalid role ${normalizedRole}`);
    }

    const dateType = workerLeaControlDate[normalizedRole];
    if (dateType === undefined) {
        throw new Error(`Invalid role ${normalizedRole}`);
    }

    const now = new Date();
    let computedStartDate = null;
    let computedEndDate = null;

    // 1. Presets
    if (today) {
        computedStartDate = new Date(now);
        computedStartDate.setHours(0, 0, 0, 0);

        computedEndDate = new Date(now);
        computedEndDate.setHours(23, 59, 59, 999);
    } else if (week) {
        computedStartDate = new Date(now);
        computedStartDate.setDate(computedStartDate.getDate() - 7);
        computedStartDate.setHours(0, 0, 0, 0);

        computedEndDate = new Date(now);
        computedEndDate.setHours(23, 59, 59, 999);
    } else if (month) {
        computedStartDate = new Date(now);
        computedStartDate.setDate(computedStartDate.getDate() - 30);
        computedStartDate.setHours(0, 0, 0, 0);

        computedEndDate = new Date(now);
        computedEndDate.setHours(23, 59, 59, 999);
    } else if (year) {
        computedStartDate = new Date(now);
        computedStartDate.setFullYear(computedStartDate.getFullYear() - 1);
        computedStartDate.setHours(0, 0, 0, 0);

        computedEndDate = new Date(now);
        computedEndDate.setHours(23, 59, 59, 999);
    }

    // 2. Explicit date ranges override presets
    if (startDate && endDate) {
        computedStartDate = new Date(startDate);
        computedEndDate = new Date(endDate);
        if (typeof endDate === "string" && endDate.length <= 10) {
            computedEndDate.setHours(23, 59, 59, 999);
        }
    } else if (startDate) {
        computedStartDate = new Date(startDate);
        computedEndDate = new Date(now);
    } else if (endDate) {
        computedStartDate = new Date(0);
        computedEndDate = new Date(endDate);
        if (typeof endDate === "string" && endDate.length <= 10) {
            computedEndDate.setHours(23, 59, 59, 999);
        }
    }

    // 3. Validation
    if (computedStartDate && Number.isNaN(computedStartDate.getTime())) {
        throw new Error("Invalid start date");
    }

    if (computedEndDate && Number.isNaN(computedEndDate.getTime())) {
        throw new Error("Invalid end date");
    }

    if (computedStartDate && computedEndDate && computedStartDate > computedEndDate) {
        throw new Error("Start date cannot be after end date");
    }

    return workerleadRepo.getleadCountByTheirRoleAndId({
        ...data,
        id: adminObjectId,
        role: normalizedRole,
        roleToControl,
        dateType,
        startDate: computedStartDate,
        endDate: computedEndDate
    });
};

const getLeadsByStatusAndAdmin = async (data = {}) => {
    const {
        status,
        id,
        filter,
        startDate,
        endDate,
        page = 1,
        limit = 50,
        search
    } = data;

    // 1. Validate Admin ID
    if (!id) {
        throw new Error("Admin ID is required");
    }

    if (!Types.ObjectId.isValid(id)) {
        throw new Error("Invalid Admin ID");
    }

    const adminObjectId = new Types.ObjectId(id);

    // 2. Find Admin by ID
    const adminObj = await adminRepo.getAdminById(id);
    if (!adminObj) {
        throw new Error("Admin not found");
    }

    if (!adminObj.role) {
        throw new Error("Admin role not found");
    }

    const adminRole = String(adminObj.role).trim().toLowerCase();

    // 3. Access workerLeadControlByRole to get assigned staff field (e.g. assignedHr, assignedStaff, assignedJrStaff)
    const assignStaff = workerLeadControlByRole[adminRole];
    if (!assignStaff) {
        throw new Error(`Role ${adminRole} is not configured for worker lead control`);
    }

    // 4. Access workerLeaControlDate to get assigned staff date field (e.g. assignedHrAt, assignedStaffAt, assignedJrStaffAt)
    const assignStaffAt = workerLeaControlDate[adminRole];
    if (!assignStaffAt) {
        throw new Error(`Role ${adminRole} does not have a configured lead date field`);
    }

    // 5. Date filter calculation (day/today, week, month, year, or explicit startDate/endDate)
    const now = new Date();
    let computedStartDate = null;
    let computedEndDate = null;

    const normalizedFilter = filter ? String(filter).trim().toLowerCase() : "";

    if (normalizedFilter === "day" || normalizedFilter === "today") {
        computedStartDate = new Date(now);
        computedStartDate.setHours(0, 0, 0, 0);

        computedEndDate = new Date(now);
        computedEndDate.setHours(23, 59, 59, 999);
    } else if (normalizedFilter === "week") {
        computedStartDate = new Date(now);
        computedStartDate.setDate(computedStartDate.getDate() - 7);
        computedStartDate.setHours(0, 0, 0, 0);

        computedEndDate = new Date(now);
        computedEndDate.setHours(23, 59, 59, 999);
    } else if (normalizedFilter === "month") {
        computedStartDate = new Date(now);
        computedStartDate.setDate(computedStartDate.getDate() - 30);
        computedStartDate.setHours(0, 0, 0, 0);

        computedEndDate = new Date(now);
        computedEndDate.setHours(23, 59, 59, 999);
    } else if (normalizedFilter === "year") {
        computedStartDate = new Date(now);
        computedStartDate.setFullYear(computedStartDate.getFullYear() - 1);
        computedStartDate.setHours(0, 0, 0, 0);

        computedEndDate = new Date(now);
        computedEndDate.setHours(23, 59, 59, 999);
    }

    // Explicit custom date range overrides presets
    if (startDate && endDate) {
        computedStartDate = new Date(startDate);
        computedEndDate = new Date(endDate);
        if (typeof endDate === "string" && endDate.length <= 10) {
            computedEndDate.setHours(23, 59, 59, 999);
        }
    } else if (startDate) {
        computedStartDate = new Date(startDate);
        computedEndDate = new Date(now);
    } else if (endDate) {
        computedStartDate = new Date(0);
        computedEndDate = new Date(endDate);
        if (typeof endDate === "string" && endDate.length <= 10) {
            computedEndDate.setHours(23, 59, 59, 999);
        }
    }

    // Validate dates
    if (computedStartDate && Number.isNaN(computedStartDate.getTime())) {
        throw new Error("Invalid start date");
    }

    if (computedEndDate && Number.isNaN(computedEndDate.getTime())) {
        throw new Error("Invalid end date");
    }

    if (computedStartDate && computedEndDate && computedStartDate > computedEndDate) {
        throw new Error("Start date cannot be after end date");
    }

    // 6. Pagination parsing
    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.max(1, Math.min(100, parseInt(limit, 10) || 50));

    // 7. Call Repository Layer
    return await workerleadRepo.getLeadsByStatusAndAdmin({
        adminId: adminObjectId,
        adminRole,
        assignStaffField: assignStaff,
        assignStaffDateField: assignStaffAt,
        status,
        startDate: computedStartDate,
        endDate: computedEndDate,
        page: parsedPage,
        limit: parsedLimit,
        search
    });
};

/**
 * Extracts and imports leads from an XLS spreadsheet using createLead
 */
const importLeadsFromXls = async (filePath, options = {}) => {
    const { importWorkerLeadsFromXls } = require("../utils/importWorkerLeadsFromXls");
    return await importWorkerLeadsFromXls(filePath, createLead, {
        defaultRole: "GDA",
        defaultStatus: "APPLIED",
        defaultCallStatus: "PENDING",
        source: "FACEBOOK",
        getLeadByPhoneFn: workerleadRepo.getLeadByPhone,
        getExistingSetsFn: workerleadRepo.getExistingPhoneAndFacebookIdSets,
        ...options
    });
};

module.exports = {
    sendOtp,
    verifyOtp,
    createLead,
    importLeadsFromXls,
    getAllLeads,
    getLeadById,
    updateLead,
    updateWorkerStatus,
    deleteLead,
    findScheduledLeads,
    schedulecall,
    getleadbyAdminRole,
    updateleadStatusbyAdminRole,
    getleadCountByTheirRoleAndId,
    getLeadsByStatusAndAdmin
};
