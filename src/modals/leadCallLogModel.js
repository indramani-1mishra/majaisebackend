const mongoose = require("mongoose");

/**
 * One phone call between a calling-team member and a worker lead, captured from the
 * caller's Android call log by the SafeHand Calling app (with the caller's consent).
 * Only calls whose number matches a worker lead are stored; other numbers are dropped
 * by the sync service and never persisted.
 */
const leadCallLogSchema = new mongoose.Schema(
    {
        admin: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", required: true, index: true },
        adminRole: { type: String, enum: ["admin", "hr", "staff", "jrstaff"] },
        lead: { type: mongoose.Schema.Types.ObjectId, ref: "WorkerLead", required: true, index: true },

        phone: { type: String, required: true, trim: true, index: true }, // normalised 10-digit number
        rawPhone: { type: String, trim: true },
        contactName: { type: String, trim: true, default: "" },

        direction: { type: String, enum: ["INCOMING", "OUTGOING", "MISSED", "REJECTED"], required: true },
        durationSeconds: { type: Number, default: 0, min: 0 },
        connected: { type: Boolean, default: false },
        startedAt: { type: Date, required: true, index: true },
        endedAt: { type: Date },

        // Device / capture context
        deviceId: { type: String, required: true },
        deviceCallId: { type: String, required: true },
        simSlot: { type: String, default: "" },        // CallLog PHONE_ACCOUNT_ID
        geocodedLocation: { type: String, default: "" },
        deviceModel: { type: String, default: "" },
        osVersion: { type: String, default: "" },
        appVersion: { type: String, default: "" },
        source: { type: String, enum: ["call_log_sync", "after_call"], default: "call_log_sync" },
        initiatedFromApp: { type: Boolean, default: false },

        // Lead state around the call
        leadStatusAtCall: { type: String, default: "" },
        leadActiveRoleAtCall: { type: String, default: "" },

        // Outcome the caller recorded after the call (via the after-call sheet)
        outcome: {
            status: { type: String },
            callStatus: { type: String },
            remark: { type: String, trim: true },
            scheduledCallDateAndTime: { type: Date },
            recordedAt: { type: Date },
        },
    },
    { timestamps: true }
);

// One row per device call per caller: makes sync idempotent.
leadCallLogSchema.index({ admin: 1, deviceId: 1, deviceCallId: 1 }, { unique: true });
leadCallLogSchema.index({ admin: 1, startedAt: -1 });
leadCallLogSchema.index({ lead: 1, startedAt: -1 });

const LeadCallLog = mongoose.models.LeadCallLog || mongoose.model("LeadCallLog", leadCallLogSchema);

module.exports = LeadCallLog;
