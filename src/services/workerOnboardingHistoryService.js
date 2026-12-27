const workerOnboardingHistoryRepository = require("../repository/workerOnboardingHistoryRepository");

const VALID_STAFF_ROLES = new Set(["hr", "admin", "staff", "jrstaff"]);

const STATUS_TO_ACTION = {
    READY_TO_WORK: "READY_TO_WORK",
    NOT_RELEVANT: "NOT_RELEVANT",
    verified: "VERIFIED",
    rejected: "REJECTED",
    SCHEDULED: "CALL_SCHEDULED",
    call_attempt: "CALL_ATTEMPT",
    "AppDownLoad&SignIn": "APP_SIGNIN",
    videoCallRequested: "VIDEO_CALL_REQUESTED",
    videoCallCompleted: "VIDEO_CALL_COMPLETED",
    jrLabel: "REASSIGNED",
    stafflabel: "REASSIGNED"
};

const extractObjectId = (value) => {
    if (!value || value === "NO STAFF AVAILABLE") return null;
    if (typeof value === "object" && value._id) return value._id;
    return value;
};

const normalizeStaffRole = (role) => {
    if (typeof role !== "string") return undefined;
    const normalized = role.trim().toLowerCase();
    return VALID_STAFF_ROLES.has(normalized) ? normalized : undefined;
};

const resolveWorkingCity = (lead, fallbackCity = "") =>
    String(lead?.workingCity || lead?.currentCity || fallbackCity || "").trim();

const resolveLeadOwnerId = (lead) => {
    if (!lead) return null;
    if (lead.activeRole === "jrstaff" && lead.assignedJrStaff) {
        return extractObjectId(lead.assignedJrStaff);
    }
    if (lead.activeRole === "hr" && lead.assignedHr) {
        return extractObjectId(lead.assignedHr);
    }
    return extractObjectId(lead.assignedStaff || lead.assignedJrStaff || lead.assignedHr);
};

const resolveTransitionAction = ({ nextStatus, isReassigned }) => {
    if (isReassigned) return "REASSIGNED";
    if (nextStatus && STATUS_TO_ACTION[nextStatus]) {
        return STATUS_TO_ACTION[nextStatus];
    }
    return "STATUS_CHANGED";
};

const recordHistory = async ({
    workerId = null,
    leadId = null,
    assignStaffId = null,
    staffRole = undefined,
    action = "STATUS_CHANGED",
    fromStatus = "NONE",
    toStatus = "UNKNOWN",
    updateBy = null,
    remark = "",
    workingCity = "",
    updatedDate = new Date()
} = {}) => {
    try {
        const safeFromStatus = String(fromStatus || "NONE");
        const safeToStatus = String(toStatus || safeFromStatus || "UNKNOWN");

        const payload = {
            action: action || "STATUS_CHANGED",
            fromStatus: safeFromStatus,
            toStatus: safeToStatus,
            updatedDate: updatedDate || new Date()
        };

        const cleanWorkerId = extractObjectId(workerId);
        const cleanLeadId = extractObjectId(leadId);
        const cleanAssignStaffId = extractObjectId(assignStaffId);
        const cleanUpdateBy = extractObjectId(updateBy);
        const cleanRole = normalizeStaffRole(staffRole);
        const cleanRemark = typeof remark === "string" ? remark.trim() : "";
        const cleanCity = typeof workingCity === "string" ? workingCity.trim() : "";

        if (cleanWorkerId) payload.workerId = cleanWorkerId;
        if (cleanLeadId) payload.leadId = cleanLeadId;
        if (cleanAssignStaffId) payload.assignStaffId = cleanAssignStaffId;
        if (cleanUpdateBy) payload.updateBy = cleanUpdateBy;
        if (cleanRole) payload.staffRole = cleanRole;
        if (cleanRemark) payload.remark = cleanRemark;
        if (cleanCity) payload.workingCity = cleanCity;

        return await workerOnboardingHistoryRepository.createWorkerOnboardingHistory(payload);
    } catch (error) {
        console.error("[WorkerOnboardingHistory] Failed to record history:", error.message);
        return null;
    }
};

const recordLeadCreatedAndAssignment = async ({
    lead,
    source = "",
    workingCity = "",
    assignedStaffId = null,
    activeRole = "staff",
    remark = ""
} = {}) => {
    if (!lead) return null;

    const leadId = extractObjectId(lead);
    const workerId = extractObjectId(lead.workerId);
    const status = lead.status || "APPLIED";
    const resolvedCity = resolveWorkingCity(lead, workingCity);
    const cleanAssignedStaffId = extractObjectId(assignedStaffId || lead.assignedStaff);
    const resolvedRole = cleanAssignedStaffId ? (activeRole || lead.activeRole || "staff") : undefined;
    const creationRemark = remark || (source ? `Lead created via ${source}` : "New lead created");

    const createdEntry = await recordHistory({
        workerId,
        leadId,
        assignStaffId: cleanAssignedStaffId,
        staffRole: resolvedRole,
        action: "LEAD_CREATED",
        fromStatus: "NONE",
        toStatus: status,
        remark: creationRemark,
        workingCity: resolvedCity
    });

    if (cleanAssignedStaffId) {
        await recordHistory({
            workerId,
            leadId,
            assignStaffId: cleanAssignedStaffId,
            staffRole: resolvedRole,
            action: "STAFF_ASSIGNED",
            fromStatus: "NONE",
            toStatus: status,
            remark: "Lead assigned to staff",
            workingCity: resolvedCity
        });
    }

    return createdEntry;
};

const recordLeadReapplied = async ({
    existingLead,
    updatedLead,
    existingWorker = null,
    workingCity = ""
} = {}) => {
    const targetLead = updatedLead || existingLead;
    if (!targetLead) return null;

    return await recordHistory({
        workerId: extractObjectId(existingWorker) || extractObjectId(targetLead.workerId),
        leadId: extractObjectId(targetLead) || extractObjectId(existingLead),
        assignStaffId: resolveLeadOwnerId(targetLead),
        staffRole: targetLead.activeRole || "staff",
        action: "REAPPLIED",
        fromStatus: existingLead?.status || "APPLIED",
        toStatus: targetLead.status || existingLead?.status || "APPLIED",
        remark: "Candidate re-applied",
        workingCity: resolveWorkingCity(targetLead, workingCity)
    });
};

const recordCallScheduled = async ({
    previousLead,
    updatedLead,
    scheduledBy = null,
    scheduleTime = null,
    remark = "",
    workingCity = ""
} = {}) => {
    const targetLead = updatedLead || previousLead;
    if (!targetLead) return null;

    const formattedTime = scheduleTime ? new Date(scheduleTime).toISOString() : "";
    const effectiveRemark = remark || (formattedTime ? `Call scheduled for ${formattedTime}` : "Call scheduled");

    return await recordHistory({
        workerId: extractObjectId(targetLead.workerId),
        leadId: extractObjectId(targetLead),
        assignStaffId: resolveLeadOwnerId(targetLead) || extractObjectId(scheduledBy),
        staffRole: targetLead.activeRole || "staff",
        action: "CALL_SCHEDULED",
        fromStatus: previousLead?.status || "APPLIED",
        toStatus: targetLead.status || "SCHEDULED",
        updateBy: extractObjectId(scheduledBy),
        remark: effectiveRemark,
        workingCity: resolveWorkingCity(targetLead, workingCity)
    });
};

const recordLeadTransition = async ({
    previousLead,
    updatedLead,
    newStatus = undefined,
    callStatus = undefined,
    actorId = null,
    actorRole = undefined,
    remark = "",
    isReassigned = false,
    workingCity = ""
} = {}) => {
    const targetLead = updatedLead || previousLead;
    if (!targetLead) return null;

    const prevStatus = previousLead?.status || "APPLIED";
    const nextStatus = newStatus || targetLead.status || prevStatus;
    const action = resolveTransitionAction({ nextStatus, isReassigned });

    let assignStaffId = resolveLeadOwnerId(targetLead);
    let staffRole = targetLead.activeRole || actorRole;

    if (nextStatus === "jrLabel") {
        assignStaffId = extractObjectId(targetLead.assignedJrStaff) || assignStaffId;
        staffRole = "jrstaff";
    } else if (nextStatus === "stafflabel") {
        assignStaffId = extractObjectId(targetLead.assignedStaff) || assignStaffId;
        staffRole = "staff";
    }

    const effectiveRemark =
        (typeof remark === "string" && remark.trim()) ||
        (callStatus ? `Call status: ${callStatus}` : "");

    return await recordHistory({
        workerId: extractObjectId(targetLead.workerId),
        leadId: extractObjectId(targetLead),
        assignStaffId,
        staffRole,
        action,
        fromStatus: prevStatus,
        toStatus: nextStatus,
        updateBy: extractObjectId(actorId),
        remark: effectiveRemark,
        workingCity: resolveWorkingCity(targetLead, workingCity)
    });
};

const linkWorkerToLead = async (leadId, workerId) => {
    return await workerOnboardingHistoryRepository.linkWorkerToLeadHistory(
        extractObjectId(leadId),
        extractObjectId(workerId)
    );
};

const recordWorkerCreated = async ({
    lead,
    worker,
    actorId = null,
    actorRole = undefined,
    remark = ""
} = {}) => {
    if (!lead && !worker) return null;
    const status = lead?.status || "READY_TO_WORK";

    return await recordHistory({
        workerId: extractObjectId(worker) || extractObjectId(lead?.workerId),
        leadId: extractObjectId(lead),
        assignStaffId: extractObjectId(worker?.ashindstaff) || resolveLeadOwnerId(lead),
        staffRole: lead?.activeRole || actorRole || "staff",
        action: "WORKER_CREATED",
        fromStatus: status,
        toStatus: status,
        updateBy: extractObjectId(actorId),
        remark: remark || "Initial onboarding worker profile created",
        workingCity: resolveWorkingCity(lead, worker?.city || "")
    });
};

const recordWhatsappAppLinkResult = async ({
    lead,
    worker = null,
    sent = false,
    mode = "",
    messageId = "",
    error = "",
    actorId = null,
    actorRole = undefined,
    isRetry = false
} = {}) => {
    if (!lead && !worker) return null;
    const status = lead?.status || "READY_TO_WORK";

    const remark = sent
        ? `${isRetry ? "Retry: " : ""}Partner app link sent via WhatsApp${mode ? ` (${mode})` : ""}${messageId ? ` [msgId: ${messageId}]` : ""}`
        : `${isRetry ? "Retry failed: " : "WhatsApp failed: "}${error || "Unknown WhatsApp error"}`;

    return await recordHistory({
        workerId: extractObjectId(worker) || extractObjectId(lead?.workerId),
        leadId: extractObjectId(lead),
        assignStaffId: extractObjectId(worker?.ashindstaff) || resolveLeadOwnerId(lead),
        staffRole: lead?.activeRole || actorRole || "staff",
        action: sent ? "WHATSAPP_SENT" : "WHATSAPP_FAILED",
        fromStatus: status,
        toStatus: status,
        updateBy: extractObjectId(actorId),
        remark,
        workingCity: resolveWorkingCity(lead, worker?.city || "")
    });
};

const getLeadTimeline = async (leadId, workerId = null) => {
    const cleanLeadId = extractObjectId(leadId);
    const cleanWorkerId = extractObjectId(workerId);
    if (cleanWorkerId) {
        return await workerOnboardingHistoryRepository.getCombinedTimeline({
            leadId: cleanLeadId,
            workerId: cleanWorkerId
        });
    }
    return await workerOnboardingHistoryRepository.getHistoryByLeadId(cleanLeadId);
};

const getWorkerTimeline = async (workerId) => {
    return await workerOnboardingHistoryRepository.getHistoryByWorkerId(extractObjectId(workerId));
};

module.exports = {
    extractObjectId,
    normalizeStaffRole,
    resolveLeadOwnerId,
    resolveTransitionAction,
    recordHistory,
    recordLeadCreatedAndAssignment,
    recordLeadReapplied,
    recordCallScheduled,
    recordLeadTransition,
    recordWorkerCreated,
    recordWhatsappAppLinkResult,
    linkWorkerToLead,
    getLeadTimeline,
    getWorkerTimeline
};
