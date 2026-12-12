const JobCard = require("../modals/jobcartModel");
const Service = require("../modals/serviceModel");
require("../modals/workerModel");
const JobCardStaffTracker = require("../modals/jobCardStaffTrackerModel");

const TWELVE_HOUR_REGEX = /^12(\s*hr|\s*hrs|\s*hour|\s*hours)?$/i;

const find12HourJobCards = async ({ search = "", page = 1, limit = 50, shift = "all" } = {}) => {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
    const skip = (safePage - 1) * safeLimit;
    const normalizedShift = String(shift || "all").trim().toLowerCase();

    const services12Hr = await Service.find({ serviceType: { $regex: TWELVE_HOUR_REGEX } })
        .select("_id")
        .lean();
    const serviceIds = services12Hr.map((s) => s._id);

    const twelveHrClauses = [{ "serviceDetails.timing": { $regex: TWELVE_HOUR_REGEX } }];
    if (serviceIds.length > 0) {
        twelveHrClauses.unshift({ "serviceDetails.service": { $in: serviceIds } });
    }

    const andConditions = [
        { status: { $in: ["assigned", "ongoing"] } },
        { $or: twelveHrClauses }
    ];

    if (normalizedShift === "day") {
        andConditions.push({ preferredShift: { $regex: "day", $options: "i" } });
    } else if (normalizedShift === "night") {
        andConditions.push({ preferredShift: { $regex: "night", $options: "i" } });
    }

    if (search && String(search).trim()) {
        const q = String(search).trim();
        andConditions.push({
            $or: [
                { "patientDetails.name": { $regex: q, $options: "i" } },
                { "patientDetails.phone": { $regex: q, $options: "i" } },
                { "patientDetails.address": { $regex: q, $options: "i" } },
                { "patientDetails.city": { $regex: q, $options: "i" } }
            ]
        });
    }

    const filter = { $and: andConditions };

    const [jobCards, totalCount] = await Promise.all([
        JobCard.find(filter)
            .select(
                "_id inquiryId patientDetails.name patientDetails.phone patientDetails.address patientDetails.city serviceStart preferredShift serviceDetails.timing serviceDetails.service workers.assigned status"
            )
            .populate("workers.assigned", "name")
            .populate("serviceDetails.service", "serviceType name")
            .populate("inquiryId", "preferredShift")
            .sort({ serviceStart: -1, createdAt: -1 })
            .skip(skip)
            .limit(safeLimit)
            .lean(),
        JobCard.countDocuments(filter)
    ]);

    return {
        jobCards,
        totalCount,
        page: safePage,
        totalPages: Math.max(1, Math.ceil(totalCount / safeLimit))
    };
};

const findJobCardByIdForTracker = async (jobCardId) => {
    return await JobCard.findById(jobCardId)
        .select(
            "_id inquiryId patientDetails.name patientDetails.phone patientDetails.address patientDetails.city serviceStart preferredShift serviceDetails.timing serviceDetails.service workers.assigned status"
        )
        .populate("workers.assigned", "name")
        .populate("serviceDetails.service", "serviceType name")
        .populate("inquiryId", "preferredShift")
        .lean();
};

const findTrackersByJobIdsAndDate = async (jobCardIds, dateStr) => {
    if (!Array.isArray(jobCardIds) || jobCardIds.length === 0) return [];
    return await JobCardStaffTracker.find({
        jobCardId: { $in: jobCardIds },
        date: dateStr
    }).lean();
};

const findTrackersByJobCardId = async (jobCardId) => {
    return await JobCardStaffTracker.find({ jobCardId })
        .sort({ date: -1 })
        .lean();
};

const upsertTrackerRecord = async (jobCardId, date, payload) => {
    return await JobCardStaffTracker.findOneAndUpdate(
        { jobCardId, date },
        { $set: { ...payload, jobCardId, date } },
        { upsert: true, returnDocument: "after", runValidators: true }
    ).lean();
};

const updateWhatsappStatusById = async (trackerId, whatsappNotified, whatsappError = "") => {
    return await JobCardStaffTracker.findByIdAndUpdate(
        trackerId,
        { $set: { whatsappNotified, whatsappError } },
        { returnDocument: "after" }
    ).lean();
};

module.exports = {
    find12HourJobCards,
    findJobCardByIdForTracker,
    findTrackersByJobIdsAndDate,
    findTrackersByJobCardId,
    upsertTrackerRecord,
    updateWhatsappStatusById
};
