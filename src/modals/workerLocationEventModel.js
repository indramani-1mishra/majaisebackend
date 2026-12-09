const mongoose = require("mongoose");

const workerLocationEventSchema = new mongoose.Schema({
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
    eventType: {
        type: String,
        enum: ["LOCATION_DISABLED", "PERMISSION_REVOKED", "HEARTBEAT_TIMEOUT", "LOCATION_NOT_FETCHED", "LOCATION_RESTORED"],
        required: true
    },
    status: {
        type: String,
        enum: ["UNRESOLVED", "RESTORED", "RESOLVED", "PENALIZED"],
        default: "UNRESOLVED",
        index: true
    },
    detectedAt: {
        type: Date,
        default: Date.now
    },
    restoredAt: {
        type: Date
    },
    durationSeconds: {
        type: Number,
        default: 0
    },
    lastKnownLocation: {
        latitude: { type: Number },
        longitude: { type: Number },
        address: { type: String, default: "" }
    },
    penalty: {
        amount: { type: Number, default: 0 },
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
        approvedAt: {
            type: Date
        }
    }
}, { timestamps: true });

workerLocationEventSchema.index({ createdAt: -1 });

module.exports = mongoose.model("WorkerLocationEvent", workerLocationEventSchema);
