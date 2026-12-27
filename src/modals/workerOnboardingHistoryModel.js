const mongoose = require("mongoose");

const workerOnboardingHistorySchema = new mongoose.Schema({
    workerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Worker",

    },
    leadId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "WorkerLead",

    },
    assignStaffId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Admin"
    },
    staffRole: {
        type: String,
        enum: ["hr", "admin", "staff", "jrstaff"],

    },
    action: {
        type: String,
        enum: [
            "LEAD_CREATED",
            "STAFF_ASSIGNED",
            "REASSIGNED",
            "REAPPLIED",
            "CALL_ATTEMPT",
            "CALL_SCHEDULED",
            "STATUS_CHANGED",
            "NOT_RELEVANT",
            "READY_TO_WORK",
            "WHATSAPP_SENT",
            "WHATSAPP_FAILED",
            "WORKER_CREATED",
            "APP_SIGNIN",
            "DOCS_UPLOADED",
            "DOCS_VERIFIED",
            "TEST_SUBMITTED",
            "TEST_PASSED",
            "VIDEO_CALL_REQUESTED",
            "VIDEO_CALL_ACCEPTED",
            "VIDEO_CALL_COMPLETED",
            "VERIFIED",
            "REJECTED"
        ],
        default: "STATUS_CHANGED",
        trim: true,
        index: true
    },
    fromStatus: {
        type: String,
        required: true
    },
    toStatus: {
        type: String,
        required: true
    },
    updatedDate: {
        type: Date,
        default: Date.now
    },
    updateBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Admin"
    },
    remark: {
        type: String,
        trim: true
    },
    workingCity: {
        type: String,
        trim: true,
        index: true
    }

}, {
    timestamps: true,
    versionKey: false
});
workerOnboardingHistorySchema.index({ leadId: 1, createdAt: 1 });
workerOnboardingHistorySchema.index({ workerId: 1, createdAt: 1 });
workerOnboardingHistorySchema.index({ assignStaffId: 1, toStatus: 1, createdAt: -1 });
workerOnboardingHistorySchema.index({ updateBy: 1, toStatus: 1, createdAt: -1 });
workerOnboardingHistorySchema.index({ assignStaffId: 1, action: 1, createdAt: -1 });
workerOnboardingHistorySchema.index({ updateBy: 1, action: 1, createdAt: -1 });
module.exports = mongoose.model("WorkerOnboardingHistory", workerOnboardingHistorySchema);