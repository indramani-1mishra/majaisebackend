const mongoose = require("mongoose");

/**
 * One phone call made or received by a calling-team member, captured from their Android
 * call log by the SafeHand Calling app (with their consent). Every incoming, outgoing,
 * missed and rejected call is stored. `lead` / `contact` are set when the number belongs
 * to a worker lead or to one of the caller's saved contacts.
 */
const recordingSchema = new mongoose.Schema(
    {
        status: { type: String, enum: ["uploaded", "missing"], required: true },
        key: { type: String },            // S3 object key (private; played through the API only)
        fileName: { type: String },       // name of the file on the phone
        mimeType: { type: String },
        sizeBytes: { type: Number },
        uploadedAt: { type: Date },
        checkedAt: { type: Date },        // when the phone last looked for it (missing)
    },
    { _id: false }
);

const leadCallLogSchema = new mongoose.Schema(
    {
        admin: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", required: true, index: true },
        adminRole: { type: String, enum: ["admin", "hr", "staff", "jrstaff"] },
        lead: { type: mongoose.Schema.Types.ObjectId, ref: "WorkerLead", default: null, index: true },
        contact: { type: mongoose.Schema.Types.ObjectId, ref: "SavedContact", default: null },

        phone: { type: String, trim: true, default: "", index: true }, // normalised 10-digit number ("" if hidden/short)
        rawPhone: { type: String, trim: true },
        contactName: { type: String, trim: true, default: "" },        // name from the phone's contacts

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

        // Lead state around the call (only when the number is a lead)
        leadStatusAtCall: { type: String, default: "" },
        leadActiveRoleAtCall: { type: String, default: "" },

        recording: { type: recordingSchema, default: undefined },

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
