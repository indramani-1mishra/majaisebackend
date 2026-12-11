const { Types } = require("mongoose");
const LeadCallLog = require("../modals/leadCallLogModel");
const CallTrackingConsent = require("../modals/callTrackingConsentModel");
const WorkerLead = require("../modals/workerlead");
const savedContactService = require("./savedContactService");

const DIRECTIONS = ["INCOMING", "OUTGOING", "MISSED", "REJECTED"];
const MAX_ENTRIES_PER_SYNC = 500;
const IST_OFFSET_MS = 330 * 60 * 1000;

const toObjectId = (id) => (Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : null);

/** Last 10 digits of an Indian mobile number, or "" if it doesn't look like one. */
const normalizePhone = (value) => {
    const digits = String(value || "").replace(/\D/g, "");
    if (digits.length < 10) return "";
    return digits.slice(-10);
};

/** Formats a lead phone may be stored in (website = 10 digits, Facebook = +91...). */
const phoneVariants = (ten) => [ten, `+91${ten}`, `91${ten}`, `0${ten}`, `+91 ${ten}`];

const startOfIstDay = (date) => {
    const shifted = new Date(date.getTime() + IST_OFFSET_MS);
    shifted.setUTCHours(0, 0, 0, 0);
    return new Date(shifted.getTime() - IST_OFFSET_MS);
};

/** Resolves { from, to } from filter=today|week|month|year or explicit start/end dates. */
const resolveRange = ({ filter, startDate, endDate }) => {
    const now = new Date();
    if (startDate || endDate) {
        const from = startDate ? new Date(startDate) : new Date(0);
        let to = endDate ? new Date(endDate) : now;
        if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(String(endDate))) {
            to = new Date(startOfIstDay(new Date(`${endDate}T12:00:00+05:30`)).getTime() + 86400000 - 1);
        }
        if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new Error("Invalid date range");
        if (from > to) throw new Error("Start date should be before end date");
        return { from, to };
    }
    const today = startOfIstDay(now);
    switch (filter) {
        case "today": return { from: today, to: now };
        case "yesterday": return { from: new Date(today.getTime() - 86400000), to: new Date(today.getTime() - 1) };
        case "week": return { from: new Date(today.getTime() - 6 * 86400000), to: now };
        case "month": return { from: new Date(today.getTime() - 29 * 86400000), to: now };
        case "year": return { from: new Date(today.getTime() - 364 * 86400000), to: now };
        default: return null;
    }
};

// ── Consent ──────────────────────────────────────────────────────────────────

const emptyConsent = { consented: false, consentVersion: null, consentedAt: null, revokedAt: null, lastSyncAt: null };

const getConsent = async (adminId) => {
    const doc = await CallTrackingConsent.findOne({ admin: adminId }).lean();
    if (!doc) return emptyConsent;
    return {
        consented: doc.consented,
        consentVersion: doc.consentVersion,
        consentedAt: doc.consentedAt,
        revokedAt: doc.revokedAt,
        lastSyncAt: doc.lastSyncAt,
    };
};

const giveConsent = async (adminId, { consentVersion, deviceId, deviceModel, appVersion }) => {
    if (!consentVersion) throw new Error("consentVersion is required");
    const doc = await CallTrackingConsent.findOneAndUpdate(
        { admin: adminId },
        {
            $set: {
                consented: true,
                consentVersion,
                consentedAt: new Date(),
                revokedAt: null,
                deviceId: deviceId || null,
                deviceModel: deviceModel || "",
                appVersion: appVersion || "",
            },
        },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    ).lean();
    return { consented: doc.consented, consentVersion: doc.consentVersion, consentedAt: doc.consentedAt, revokedAt: null, lastSyncAt: doc.lastSyncAt };
};

const revokeConsent = async (adminId) => {
    const doc = await CallTrackingConsent.findOneAndUpdate(
        { admin: adminId },
        { $set: { consented: false, revokedAt: new Date() } },
        { returnDocument: "after" }
    ).lean();
    if (!doc) return emptyConsent;
    return { consented: false, consentVersion: doc.consentVersion, consentedAt: doc.consentedAt, revokedAt: doc.revokedAt, lastSyncAt: doc.lastSyncAt };
};

// ── Sync ─────────────────────────────────────────────────────────────────────

const buildLeadIndex = async (phones) => {
    const unique = [...new Set(phones.filter(Boolean))];
    if (unique.length === 0) return new Map();
    const leads = await WorkerLead.find(
        { phone: { $in: unique.flatMap(phoneVariants) } },
        { _id: 1, phone: 1, status: 1, activeRole: 1 }
    ).lean();
    const index = new Map();
    for (const lead of leads) {
        const key = normalizePhone(lead.phone);
        if (key && !index.has(key)) index.set(key, lead);
    }
    return index;
};

const toLogDoc = (admin, entry, lead, contact, context) => {
    const startedAt = new Date(entry.startedAt);
    const durationSeconds = Math.max(0, Math.round(Number(entry.durationSeconds) || 0));
    lead = lead || {};
    return {
        admin: admin.id,
        adminRole: admin.role,
        lead: lead._id || null,
        contact: contact?._id || null,
        phone: normalizePhone(entry.phoneNumber),
        rawPhone: String(entry.phoneNumber || ""),
        contactName: entry.contactName || "",
        direction: entry.direction,
        durationSeconds,
        connected: durationSeconds > 0 && (entry.direction === "OUTGOING" || entry.direction === "INCOMING"),
        startedAt,
        endedAt: new Date(startedAt.getTime() + durationSeconds * 1000),
        deviceId: context.deviceId,
        deviceCallId: String(entry.deviceCallId),
        simSlot: entry.simSlot || "",
        geocodedLocation: entry.geocodedLocation || "",
        deviceModel: context.deviceModel || "",
        osVersion: context.osVersion || "",
        appVersion: context.appVersion || "",
        initiatedFromApp: Boolean(entry.initiatedFromApp),
        leadStatusAtCall: lead.status || "",
        leadActiveRoleAtCall: lead.activeRole || "",
    };
};

const isValidEntry = (e) =>
    e && e.deviceCallId && DIRECTIONS.includes(e.direction) && e.startedAt && !Number.isNaN(new Date(e.startedAt).getTime());

/**
 * Stores every call in a batch of device call-log entries (incoming, outgoing, missed and
 * rejected). Calls are linked to a worker lead and/or the caller's saved contact when the
 * number matches one.
 */
const syncCallLogs = async (admin, body) => {
    const { deviceId, appVersion, deviceModel, osVersion } = body || {};
    const entries = Array.isArray(body?.entries) ? body.entries : [];
    if (!deviceId) throw new Error("deviceId is required");
    if (entries.length > MAX_ENTRIES_PER_SYNC) throw new Error(`At most ${MAX_ENTRIES_PER_SYNC} entries per request`);

    const consent = await CallTrackingConsent.findOne({ admin: admin.id }).lean();
    if (!consent || !consent.consented) {
        const err = new Error("Call tracking consent not given");
        err.statusCode = 403;
        throw err;
    }

    const valid = entries.filter(isValidEntry);
    const phones = valid.map((e) => normalizePhone(e.phoneNumber));
    const [leadIndex, contactIndex] = await Promise.all([
        buildLeadIndex(phones),
        savedContactService.indexByPhone(admin.id, phones),
    ]);
    const context = { deviceId, appVersion, deviceModel, osVersion };

    let matchedLeads = 0;
    let matchedContacts = 0;
    const ops = [];
    for (const entry of valid) {
        const ten = normalizePhone(entry.phoneNumber);
        const lead = leadIndex.get(ten) || null;
        const contact = contactIndex.get(ten) || null;
        if (lead) matchedLeads++;
        if (contact) matchedContacts++;
        const doc = toLogDoc(admin, entry, lead, contact, context);
        const { durationSeconds, connected, endedAt, lead: leadId, contact: contactId, ...insertOnly } = doc;
        ops.push({
            updateOne: {
                filter: { admin: doc.admin, deviceId: doc.deviceId, deviceCallId: doc.deviceCallId },
                // Duration can grow if the first sync ran while the call log row was still settling.
                // lead/contact are refreshed each sync: a number may be saved after the call.
                update: {
                    $setOnInsert: insertOnly,
                    $max: { durationSeconds },
                    $set: { connected, endedAt, lead: leadId, contact: contactId },
                },
                upsert: true,
            },
        });
    }

    let inserted = 0;
    if (ops.length) {
        const result = await LeadCallLog.bulkWrite(ops, { ordered: false });
        inserted = result.upsertedCount || 0;
    }
    await CallTrackingConsent.updateOne({ admin: admin.id }, { $set: { lastSyncAt: new Date(), deviceId } });

    return {
        received: entries.length,
        invalid: entries.length - valid.length,
        stored: ops.length,
        inserted,
        matchedLeads,
        matchedContacts,
    };
};

/**
 * Saves the outcome the caller recorded right after a call, creating the call row if the
 * background sync hasn't stored it yet.
 */
const recordAfterCall = async (admin, body) => {
    const { deviceId, entry, outcome, leadId, appVersion, deviceModel, osVersion } = body || {};
    if (!deviceId) throw new Error("deviceId is required");
    if (!isValidEntry(entry)) throw new Error("A valid call entry is required");

    const ten = normalizePhone(entry.phoneNumber);
    let lead = null;
    const leadObjectId = toObjectId(leadId);
    if (leadObjectId) lead = await WorkerLead.findById(leadObjectId, { _id: 1, phone: 1, status: 1, activeRole: 1 }).lean();
    if (!lead) lead = (await buildLeadIndex([ten])).get(ten) || null;
    const contact = (await savedContactService.indexByPhone(admin.id, [ten])).get(ten) || null;

    const doc = toLogDoc(admin, { ...entry, initiatedFromApp: entry.initiatedFromApp }, lead, contact, { deviceId, appVersion, deviceModel, osVersion });
    const { durationSeconds, connected, endedAt, ...insertOnly } = doc;

    const outcomeDoc = {
        status: outcome?.status,
        callStatus: outcome?.callStatus,
        remark: outcome?.remark,
        scheduledCallDateAndTime: outcome?.scheduledCallDateAndTime ? new Date(outcome.scheduledCallDateAndTime) : undefined,
        recordedAt: new Date(),
    };

    return LeadCallLog.findOneAndUpdate(
        { admin: doc.admin, deviceId: doc.deviceId, deviceCallId: doc.deviceCallId },
        {
            $setOnInsert: { ...insertOnly, source: "after_call" },
            $max: { durationSeconds },
            $set: { connected, endedAt, outcome: outcomeDoc },
        },
        { upsert: true, returnDocument: "after" }
    ).lean();
};

// ── Reads ────────────────────────────────────────────────────────────────────

const LEAD_FIELDS = "name phone status callStatus applyForPosition currentCity activeRole";

const listCallLogs = async ({ adminId, leadId, phone, direction, connected, recorded, filter, startDate, endDate, page = 1, limit = 20 }) => {
    const query = {};
    if (adminId) query.admin = toObjectId(adminId);
    if (leadId) query.lead = toObjectId(leadId);
    const ten = normalizePhone(phone);
    if (ten) query.phone = ten;
    if (direction && DIRECTIONS.includes(direction)) query.direction = direction;
    if (connected === "true") query.connected = true;
    if (connected === "false") query.connected = false;
    if (recorded === "true") query["recording.status"] = "uploaded";
    if (recorded === "false") query["recording.status"] = { $ne: "uploaded" };
    const range = resolveRange({ filter, startDate, endDate });
    if (range) query.startedAt = { $gte: range.from, $lte: range.to };

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

    const [logs, total] = await Promise.all([
        LeadCallLog.find(query)
            .sort({ startedAt: -1 })
            .skip((pageNum - 1) * limitNum)
            .limit(limitNum)
            .populate("lead", LEAD_FIELDS)
            .populate("contact", "name phone note")
            .populate("admin", "name role phone")
            .select("-recording.key")
            .lean(),
        LeadCallLog.countDocuments(query),
    ]);
    return { logs, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) };
};

const getCallStats = async ({ adminId, filter = "today", startDate, endDate }) => {
    const match = { admin: toObjectId(adminId) };
    const range = resolveRange({ filter, startDate, endDate });
    if (range) match.startedAt = { $gte: range.from, $lte: range.to };

    const [summary] = await LeadCallLog.aggregate([
        { $match: match },
        {
            $group: {
                _id: null,
                totalCalls: { $sum: 1 },
                outgoing: { $sum: { $cond: [{ $eq: ["$direction", "OUTGOING"] }, 1, 0] } },
                incoming: { $sum: { $cond: [{ $eq: ["$direction", "INCOMING"] }, 1, 0] } },
                missed: { $sum: { $cond: [{ $in: ["$direction", ["MISSED", "REJECTED"]] }, 1, 0] } },
                connected: { $sum: { $cond: ["$connected", 1, 0] } },
                notConnectedOutgoing: {
                    $sum: { $cond: [{ $and: [{ $eq: ["$direction", "OUTGOING"] }, { $eq: ["$connected", false] }] }, 1, 0] },
                },
                talkTimeSeconds: { $sum: "$durationSeconds" },
                longestCallSeconds: { $max: "$durationSeconds" },
                recorded: { $sum: { $cond: [{ $eq: ["$recording.status", "uploaded"] }, 1, 0] } },
                recordingMissing: {
                    $sum: { $cond: [{ $and: ["$connected", { $ne: ["$recording.status", "uploaded"] }] }, 1, 0] },
                },
                leads: { $addToSet: "$lead" },
                numbers: { $addToSet: "$phone" },
                firstCallAt: { $min: "$startedAt" },
                lastCallAt: { $max: "$startedAt" },
            },
        },
        {
            $project: {
                _id: 0,
                totalCalls: 1, outgoing: 1, incoming: 1, missed: 1, connected: 1, notConnectedOutgoing: 1,
                talkTimeSeconds: 1, longestCallSeconds: 1, firstCallAt: 1, lastCallAt: 1, recorded: 1, recordingMissing: 1,
                uniqueLeads: { $size: { $filter: { input: "$leads", cond: { $ne: ["$$this", null] } } } },
                uniqueNumbers: { $size: { $filter: { input: "$numbers", cond: { $ne: ["$$this", ""] } } } },
                avgConnectedCallSeconds: {
                    $cond: [{ $gt: ["$connected", 0] }, { $round: [{ $divide: ["$talkTimeSeconds", "$connected"] }, 0] }, 0],
                },
            },
        },
    ]);

    return {
        range: range ? { from: range.from, to: range.to } : null,
        ...(summary || {
            totalCalls: 0, outgoing: 0, incoming: 0, missed: 0, connected: 0, notConnectedOutgoing: 0,
            talkTimeSeconds: 0, longestCallSeconds: 0, firstCallAt: null, lastCallAt: null, uniqueLeads: 0, avgConnectedCallSeconds: 0,
            recorded: 0, recordingMissing: 0, uniqueNumbers: 0,
        }),
    };
};

// ── Recordings ───────────────────────────────────────────────────────────────

const notFound = (message) => Object.assign(new Error(message), { statusCode: 404 });

/** The caller's own call row, used to check an upload before the file is accepted. */
const findOwnCall = async (adminId, deviceId, deviceCallId) => {
    if (!deviceId || !deviceCallId) {
        throw Object.assign(new Error("deviceId and deviceCallId are required"), { statusCode: 400 });
    }
    const call = await LeadCallLog.findOne(
        { admin: adminId, deviceId: String(deviceId), deviceCallId: String(deviceCallId) },
        { _id: 1, recording: 1 }
    ).lean();
    if (!call) throw notFound("Call not synced yet");
    return call;
};

const attachRecording = async (callId, file) => {
    const recording = {
        status: "uploaded",
        key: file.key,
        fileName: file.originalname || "",
        mimeType: file.mimetype || file.contentType || "",
        sizeBytes: file.size || 0,
        uploadedAt: new Date(),
    };
    await LeadCallLog.updateOne({ _id: callId }, { $set: { recording } });
    const { key, ...publicFields } = recording;
    return publicFields;
};

/** The phone looked for these calls' recordings and found none (auto-record off, or the dialer can't). */
const markRecordingsMissing = async (adminId, deviceId, deviceCallIds) => {
    const ids = (Array.isArray(deviceCallIds) ? deviceCallIds : []).map(String).slice(0, 500);
    if (!deviceId || !ids.length) return { updated: 0 };
    const res = await LeadCallLog.updateMany(
        { admin: adminId, deviceId: String(deviceId), deviceCallId: { $in: ids }, "recording.status": { $ne: "uploaded" } },
        { $set: { recording: { status: "missing", checkedAt: new Date() } } }
    );
    return { updated: res.modifiedCount || 0 };
};

/** Call row with its private recording key, for playback. */
const getRecordedCall = async (logId) => {
    const id = toObjectId(logId);
    if (!id) throw notFound("Recording not found");
    const call = await LeadCallLog.findById(id, { admin: 1, recording: 1, phone: 1, startedAt: 1 }).lean();
    if (!call || call.recording?.status !== "uploaded" || !call.recording.key) throw notFound("Recording not found");
    return call;
};

module.exports = {
    normalizePhone,
    getConsent,
    giveConsent,
    revokeConsent,
    syncCallLogs,
    recordAfterCall,
    listCallLogs,
    getCallStats,
    findOwnCall,
    attachRecording,
    markRecordingsMissing,
    getRecordedCall,
};
