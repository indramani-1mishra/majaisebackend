const mongoose = require("mongoose");
const AdminModel = require("../modals/adminModal");
const trackerRepo = require("../repository/jobCardStaffTrackerRepository");
const { sendBackupStaffWhatsapp } = require("../utils/sendBackupStaffWhatsapp");

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const toISTDateString = (dateValue = new Date()) => {
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) return "";
    const ist = new Date(d.getTime() + IST_OFFSET_MS);
    const year = ist.getUTCFullYear();
    const month = String(ist.getUTCMonth() + 1).padStart(2, "0");
    const day = String(ist.getUTCDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
};

const is12HourTiming = (timing) => {
    const normalized = String(timing || "").trim().toLowerCase();
    return /^12(\s*hr|\s*hrs|\s*hour|\s*hours)?$/.test(normalized);
};

const is12HourJobCard = (jobCard) => {
    const serviceType = jobCard?.serviceDetails?.service?.serviceType;
    const timing = jobCard?.serviceDetails?.timing;
    return is12HourTiming(serviceType) || is12HourTiming(timing);
};

const normalizeStaffStatus = (rawStatus) => {
    const s = String(rawStatus || "").trim().toLowerCase();
    if (s === "apsent" || s === "failed" || s === "faild") return "absent";
    if (s === "present" || s === "backup" || s === "absent") return s;
    return null;
};

/**
 * Parses staff check-in time from datetime-local ("YYYY-MM-DDTHH:mm"), time ("HH:mm"),
 * or ISO/Date values into a valid Date, interpreting timezone-naive strings in IST (+05:30).
 */
const parseStaffCheckInTime = (rawValue, targetDate) => {
    if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
        return null;
    }

    if (rawValue instanceof Date) {
        if (Number.isNaN(rawValue.getTime())) {
            throw new Error("Invalid staffCheckInTime value");
        }
        return rawValue;
    }

    const str = String(rawValue).trim();
    let candidate = str;

    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(str)) {
        const withSeconds = str.length === 16 ? `${str}:00` : str;
        candidate = `${withSeconds}+05:30`;
    } else if (/^\d{2}:\d{2}(:\d{2})?$/.test(str) && targetDate) {
        const withSeconds = str.length === 5 ? `${str}:00` : str;
        candidate = `${targetDate}T${withSeconds}+05:30`;
    }

    const parsed = new Date(candidate);
    if (Number.isNaN(parsed.getTime())) {
        throw new Error(`Invalid staffCheckInTime format: "${str}".`);
    }
    return parsed;
};

const formatMinimalJobCardRow = (job, todayRecord = null) => {
    const patient = job.patientDetails || {};
    const addressParts = [patient.address, patient.city].filter(Boolean);
    const assignedWorker = job.workers?.assigned;
    return {
        jobCardId: job._id,
        name: patient.name || "N/A",
        phone: patient.phone || "",
        address: addressParts.join(", ") || "N/A",
        jobStartDate: job.serviceStart,
        jobStartDateStr: toISTDateString(job.serviceStart),
        assignedWorkerName: assignedWorker?.name || "Unassigned",
        status: job.status,
        shiftTiming: job.serviceDetails?.service?.serviceType || job.serviceDetails?.timing || "12hr",
        todayStatus: todayRecord?.staffStatus || null,
        todayTracker: todayRecord || null
    };
};

const get12HourJobCardsService = async (query = {}) => {
    const todayDate = toISTDateString(new Date());
    const { jobCards, totalCount, page, totalPages } = await trackerRepo.find12HourJobCards(query);
    const jobIds = jobCards.map((j) => j._id);
    const todayTrackers = await trackerRepo.findTrackersByJobIdsAndDate(jobIds, todayDate);

    const trackerByJobId = new Map();
    for (const row of todayTrackers) {
        trackerByJobId.set(String(row.jobCardId), row);
    }

    const jobs = jobCards.map((job) => formatMinimalJobCardRow(job, trackerByJobId.get(String(job._id)) || null));

    return {
        jobs,
        todayDate,
        pagination: { totalCount, page, totalPages }
    };
};

const getJobCardTrackingCalendarService = async (jobCardId) => {
    if (!jobCardId || !mongoose.Types.ObjectId.isValid(jobCardId)) {
        throw new Error(`Invalid jobCardId format: "${jobCardId || ""}".`);
    }

    const jobCard = await trackerRepo.findJobCardByIdForTracker(jobCardId);
    if (!jobCard) {
        throw new Error("JobCard not found");
    }

    if (!is12HourJobCard(jobCard)) {
        const foundType = jobCard.serviceDetails?.service?.serviceType || jobCard.serviceDetails?.timing || "unknown";
        throw new Error(`Staff tracker only supports 12-hour JobCards (found "${foundType}").`);
    }

    const recordsList = await trackerRepo.findTrackersByJobCardId(jobCardId);
    const recordsByDate = {};
    for (const rec of recordsList) {
        recordsByDate[rec.date] = rec;
    }

    const todayDate = toISTDateString(new Date());
    return {
        jobCard: formatMinimalJobCardRow(jobCard, recordsByDate[todayDate] || null),
        todayDate,
        recordsByDate,
        recordsList
    };
};

const markJobCardStaffStatusService = async (input = {}) => {
    const {
        jobCardId,
        date,
        staffStatus: rawStatus,
        backupStaffName,
        staffCheckInTime: rawCheckInTime,
        remarks = "",
        adminId
    } = input;

    if (!jobCardId || !mongoose.Types.ObjectId.isValid(jobCardId)) {
        throw new Error(`Invalid jobCardId format: "${jobCardId || ""}".`);
    }
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(String(date).trim())) {
        throw new Error("Valid date in YYYY-MM-DD format is required");
    }

    const targetDate = String(date).trim();
    const staffStatus = normalizeStaffStatus(rawStatus);
    if (!staffStatus) {
        throw new Error(`Invalid staffStatus: "${rawStatus}". Must be present, backup, or absent.`);
    }

    const jobCard = await trackerRepo.findJobCardByIdForTracker(jobCardId);
    if (!jobCard) {
        throw new Error("JobCard not found");
    }

    if (!is12HourJobCard(jobCard)) {
        const foundType = jobCard.serviceDetails?.service?.serviceType || jobCard.serviceDetails?.timing || "unknown";
        throw new Error(`Staff tracker only tracks 12-hour JobCards (received "${foundType}").`);
    }

    if (!["assigned", "ongoing"].includes(String(jobCard.status || "").toLowerCase())) {
        throw new Error(`Only assigned or ongoing JobCards can be tracked (current status: "${jobCard.status}").`);
    }

    const jobStartDateStr = toISTDateString(jobCard.serviceStart);
    const todayDateStr = toISTDateString(new Date());
    if (jobStartDateStr && targetDate < jobStartDateStr) {
        throw new Error(`Cannot mark attendance before JobCard start date (${jobStartDateStr}).`);
    }
    if (targetDate > todayDateStr) {
        throw new Error(`Cannot mark attendance for a future date (${targetDate}).`);
    }

    // Resolve admin name securely from DB using authenticated token's adminId
    let resolvedAdminId = null;
    let markedByName = "Admin";
    if (adminId && mongoose.Types.ObjectId.isValid(adminId)) {
        resolvedAdminId = adminId;
        const adminDoc = await AdminModel.findById(adminId).select("name").lean();
        if (adminDoc?.name) {
            markedByName = adminDoc.name;
        }
    }

    const assignedWorker = jobCard.workers?.assigned;
    const assignedWorkerId = assignedWorker?._id || assignedWorker || null;
    const assignedWorkerName = assignedWorker?.name || "";

    let staffName = assignedWorkerName;
    let isAssignedStaffPresent = false;
    let staffCheckInTime = null;

    if (staffStatus === "present") {
        isAssignedStaffPresent = true;
        staffName = assignedWorkerName || "Assigned Staff";
        staffCheckInTime = parseStaffCheckInTime(rawCheckInTime, targetDate);
    } else if (staffStatus === "absent") {
        isAssignedStaffPresent = false;
        staffName = assignedWorkerName || "Assigned Staff";
        staffCheckInTime = null;
    } else if (staffStatus === "backup") {
        const cleanBackupName = String(backupStaffName || "").trim();
        if (!cleanBackupName) {
            throw new Error("Backup staff name is required when marking status as backup");
        }
        isAssignedStaffPresent = false;
        staffName = cleanBackupName;
        staffCheckInTime = parseStaffCheckInTime(rawCheckInTime, targetDate);
    }

    let trackerRecord = await trackerRepo.upsertTrackerRecord(jobCardId, targetDate, {
        staffStatus,
        staffName,
        isAssignedStaffPresent,
        assignedWorkerId,
        shiftTiming: "12hr",
        staffCheckInTime,
        markedBy: resolvedAdminId,
        markedByName,
        remarks: String(remarks || "").trim(),
        ...(staffStatus !== "backup" ? { whatsappNotified: false, whatsappError: "" } : {})
    });

    let whatsappResult = null;
    if (staffStatus === "backup") {
        whatsappResult = await sendBackupStaffWhatsapp({
            clientPhone: jobCard.patientDetails?.phone,
            clientName: jobCard.patientDetails?.name,
            backupStaffName: staffName,
            date: targetDate
        });

        trackerRecord = await trackerRepo.updateWhatsappStatusById(
            trackerRecord._id,
            Boolean(whatsappResult?.sent),
            whatsappResult?.error || ""
        );
    }

    return {
        tracker: trackerRecord,
        whatsapp: whatsappResult
    };
};

module.exports = {
    toISTDateString,
    is12HourTiming,
    normalizeStaffStatus,
    parseStaffCheckInTime,
    get12HourJobCardsService,
    getJobCardTrackingCalendarService,
    markJobCardStaffStatusService
};
