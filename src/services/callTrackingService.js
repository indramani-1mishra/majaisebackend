const { Types } = require("mongoose");
const LeadCallLog = require("../modals/leadCallLogModel");
const CallTrackingConsent = require("../modals/callTrackingConsentModel");
const WorkerLead = require("../modals/workerlead");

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

const toLogDoc = (admin, entry, lead, context) => {
    const startedAt = new Date(entry.startedAt);
    const durationSeconds = Math.max(0, Math.round(Number(entry.durationSeconds) || 0));
    return {
        admin: admin.id,
        adminRole: admin.role,
        lead: lead._id,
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
 * Stores the lead calls in a batch of device call-log entries.
 * Entries whose number does not belong to a worker lead are dropped (never stored).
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
    const index = await buildLeadIndex(valid.map((e) => normalizePhone(e.phoneNumber)));
    const context = { deviceId, appVersion, deviceModel, osVersion };

    const ops = [];
    for (const entry of valid) {
        const lead = index.get(normalizePhone(entry.phoneNumber));
        if (!lead) continue;
        const doc = toLogDoc(admin, entry, lead, context);
        const { durationSeconds, connected, endedAt, ...insertOnly } = doc;
        ops.push({
            updateOne: {
                filter: { admin: doc.admin, deviceId: doc.deviceId, deviceCallId: doc.deviceCallId },
                // Duration can grow if the first sync ran while the call log row was still settling.
                update: { $setOnInsert: insertOnly, $max: { durationSeconds }, $set: { connected, endedAt } },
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
        matchedLeads: ops.length,
        inserted,
        ignoredNonLead: valid.length - ops.length,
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

    let lead = null;
    const leadObjectId = toObjectId(leadId);
    if (leadObjectId) lead = await WorkerLead.findById(leadObjectId, { _id: 1, phone: 1, status: 1, activeRole: 1 }).lean();
    if (!lead) lead = (await buildLeadIndex([normalizePhone(entry.phoneNumber)])).get(normalizePhone(entry.phoneNumber));
    if (!lead) throw new Error("No worker lead matches this phone number");

    const doc = toLogDoc(admin, { ...entry, initiatedFromApp: entry.initiatedFromApp }, lead, { deviceId, appVersion, deviceModel, osVersion });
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

const listCallLogs = async ({ adminId, leadId, direction, connected, filter, startDate, endDate, page = 1, limit = 20 }) => {
    const query = {};
    if (adminId) query.admin = toObjectId(adminId);
    if (leadId) query.lead = toObjectId(leadId);
    if (direction && DIRECTIONS.includes(direction)) query.direction = direction;
    if (connected === "true") query.connected = true;
    if (connected === "false") query.connected = false;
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
            .populate("admin", "name role phone")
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
                leads: { $addToSet: "$lead" },
                firstCallAt: { $min: "$startedAt" },
                lastCallAt: { $max: "$startedAt" },
            },
        },
        {
            $project: {
                _id: 0,
                totalCalls: 1, outgoing: 1, incoming: 1, missed: 1, connected: 1, notConnectedOutgoing: 1,
                talkTimeSeconds: 1, longestCallSeconds: 1, firstCallAt: 1, lastCallAt: 1,
                uniqueLeads: { $size: "$leads" },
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
        }),
    };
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
};
