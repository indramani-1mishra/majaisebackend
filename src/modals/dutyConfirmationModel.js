const mongoose = require("mongoose");

const dutyConfirmationSchema = new mongoose.Schema({
    workerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Worker",
        required: true,
        index: true
    },
    jobId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "JobCard",
        required: true,
        index: true
    },
    shiftDate: {
        type: String, // "YYYY-MM-DD" in Asia/Kolkata
        required: true,
        index: true
    },
    shiftType: {
        type: String,
        default: "12hr"
    },
    scheduledStartTime: {
        type: Date,
        required: true
    },
    status: {
        type: String,
        enum: ["PENDING", "CONFIRMED", "DECLINED", "NO_RESPONSE"],
        default: "PENDING",
        index: true
    },
    reminders: [{
        sentAt: {
            type: Date,
            default: Date.now
        },
        reminderNumber: {
            type: Number,
            default: 1
        },
        fcmMessageId: {
            type: String,
            default: ""
        }
    }],
    confirmedAt: {
        type: Date
    },
    declinedAt: {
        type: Date
    },
    declineReason: {
        type: String,
        default: ""
    },
    needsReplacement: {
        type: Boolean,
        default: false,
        index: true
    },
    replacementAssigned: {
        type: Boolean,
        default: false
    },
    adminEscalated: {
        type: Boolean,
        default: false
    },
    adminEscalatedAt: {
        type: Date
    },
    lastResponseSource: {
        type: String,
        enum: ["CALL_SCREEN", "HOME_CARD", "CALLKIT", "ADMIN", "SYSTEM"],
        default: "CALL_SCREEN"
    },
    penalty: {
        eligibleAmount: {
            type: Number,
            default: 0 // Equivalent to 2 days' pay
        },
        status: {
            type: String,
            enum: ["NONE", "PENDING_REVIEW", "APPROVED", "WAIVED"],
            default: "NONE"
        },
        approvedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Admin"
        },
        transactionId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "WorkerTransactionHistory"
        },
        remarks: {
            type: String,
            default: ""
        },
        reviewedAt: {
            type: Date
        }
    }
}, { timestamps: true });

// Ensure unique record per worker, job, and date
dutyConfirmationSchema.index({ workerId: 1, jobId: 1, shiftDate: 1 }, { unique: true });
dutyConfirmationSchema.index({ createdAt: -1 });

module.exports = mongoose.model("DutyConfirmation", dutyConfirmationSchema);
