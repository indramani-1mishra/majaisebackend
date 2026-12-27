const WorkerOnboardingHistory = require("../modals/workerOnboardingHistoryModel");

const HISTORY_POPULATE = [
    { path: "assignStaffId", select: "name role phone" },
    { path: "updateBy", select: "name role" }
];

async function findHistory(filter) {
    return await WorkerOnboardingHistory.find(filter)
        .populate(HISTORY_POPULATE)
        .sort({ createdAt: 1 })
        .lean();
}

async function createWorkerOnboardingHistory(historyData) {
    return await WorkerOnboardingHistory.create(historyData);
}

async function getHistoryByLeadId(leadId) {
    if (!leadId) return [];
    return await findHistory({ leadId });
}

async function getHistoryByWorkerId(workerId) {
    if (!workerId) return [];
    return await findHistory({ workerId });
}

async function getCombinedTimeline({ leadId, workerId } = {}) {
    const orFilters = [];
    if (leadId) orFilters.push({ leadId });
    if (workerId) orFilters.push({ workerId });
    if (orFilters.length === 0) return [];
    return await findHistory(orFilters.length === 1 ? orFilters[0] : { $or: orFilters });
}

async function linkWorkerToLeadHistory(leadId, workerId) {
    if (!leadId || !workerId) return null;
    return await WorkerOnboardingHistory.updateMany(
        {
            leadId,
            $or: [{ workerId: { $exists: false } }, { workerId: null }]
        },
        { $set: { workerId } }
    );
}

module.exports = {
    createWorkerOnboardingHistory,
    getHistoryByLeadId,
    getHistoryByWorkerId,
    getCombinedTimeline,
    linkWorkerToLeadHistory
};