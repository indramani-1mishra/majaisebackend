
const mongoose = require("mongoose");

const workerLeadSchema = new mongoose.Schema(
    {
        // Applicant basic information
        name: {
            type: String,
            required: true,
            trim: true,
        },

        phone: {
            type: String,
            required: true,
            trim: true,
            unique: true,
        },

        applyForPosition: {
            type: String,
            enum: ["GDA", "NURSE", "OTHER"],
        },

        currentCity: {
            type: String,
            trim: true,
        },

        source: {
            type: String,
        },

        facebookLeadId: {
            type: String,
            unique: true,
            sparse: true,
        },

        otp: {
            type: String,
            trim: true,
        },
        otpSentAt: {
            type: Date,
        },
        expireAt: {
            type: Date,
        },

        phoneVerified: {
            type: Boolean,
            default: false,
        },

        currentCity: {
            type: String,
            trim: true,
        },
        source: {
            type: String,
        },

        workingCity: {
            type: String,
            trim: true,
        },

        // Job information


        experienceType: {
            type: String,
            enum: ["FRESHER", "EXPERIENCED"],

        },

        experienceYears: {
            type: Number,
            default: 0,
            min: 0,
        },
        gender: {
            type: String,
            enum: ["MALE", "FEMALE"],
            trim: true,
        },
        // Lead status
        status: {
            type: String,
            enum: [

                "APPLIED",
                "call_attempt",
                "SCHEDULED",
                "READY_TO_WORK",
                "jrLabel",
                "stafflabel",
                "NOT_RELEVANT",
                "AppDownLoad&SignIn",
                "videoCallRequested",
                "videoCallCompleted",
                "verified",
                "rejected"
            ],
            default: "APPLIED",
            index: true,
        },
        callStatus: {
            type: String,
            enum: [
                "PENDING",
                "NOT_CONNECT",
                "WRONG_NUMBER",
                "NOT_ANSWER",
                "CONNECT",
            ],
            default: "PENDING",
            index: true,
        },
        scheduledCallDateAndTime: {
            type: Date,
        },
        scheduledBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Admin",
            default: null,
            index: true,
        },
        // HR who is handling this lead
        assignedStaff: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Admin",
            default: null,
            index: true
        },
        assignedHr: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Admin",
            default: null,
            index: true
        },
        assignedJrStaff: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Admin",
            default: null,
            index: true
        },
        workerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Worker",
            default: null,
            index: true
        },
        assignedStaffAt: { type: Date, default: null },
        assignedHrAt: { type: Date, default: null },
        assignedJrStaffAt: { type: Date, default: null },
        activeRole: {
            type: String,
            enum: ["staff", "jrstaff", "hr"],
            default: "staff",
            index: true,
        },
        // Latest remark from HR
        remark: {
            type: String,
            default: "",
            trim: true,
        },
        applink: {
            type: String,
            default: "https://play.google.com/store/apps/details?id=com.safehandlifecare.partner",
            trim: true,
        },
        whatsappStatus: {
            type: String,
            enum: ["NOT_SENT", "SENT", "FAILED"],
            default: "NOT_SENT",
            index: true,
        },
        whatsappMessageId: {
            type: String,
            default: "",
            trim: true,
        },
        whatsappSentAt: {
            type: Date,
            default: null,
        },
        whatsappLastError: {
            type: String,
            default: "",
            trim: true,
        },
        whatsappRetryCount: {
            type: Number,
            default: 0,
            min: 0,
        },
        againAplied: {
            type: Boolean,
            default: false,
        },
        applyHightory: [{
            againAplied: {
                type: Boolean,
                default: false,
            },
            againApplieadAt: {
                type: Date,
                default: Date.now,
            }
        }],

        statusHistory: [
            {
                fromStatus: String,
                toStatus: String,
                changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Admin" },
                changedRole: String,
                timestamp: { type: Date, default: Date.now }
            }
        ]

    },
    {
        timestamps: true,
    }
);

// Compound indexes for optimal production querying and role-based custody
workerLeadSchema.index({ assignedStaff: 1, activeRole: 1, status: 1 });
workerLeadSchema.index({ assignedJrStaff: 1, activeRole: 1, status: 1 });
workerLeadSchema.index({ assignedHr: 1, activeRole: 1, status: 1 });
workerLeadSchema.index({ "statusHistory.changedBy": 1, "statusHistory.timestamp": 1 });
workerLeadSchema.index({ "statusHistory.changedBy": 1, "statusHistory.toStatus": 1, "statusHistory.timestamp": 1 });

const workerLeadModel = mongoose.model(
    "WorkerLead",
    workerLeadSchema
);

module.exports = workerLeadModel;

