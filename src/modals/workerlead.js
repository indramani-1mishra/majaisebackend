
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
            index: true,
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
        applyForPosition: {
            type: String,
            enum: ["GDA", "NURSE", "OTHER"],

        },

        experienceType: {
            type: String,
            enum: ["FRESHER", "EXPERIENCED"],

        },

        experienceYears: {
            type: Number,
            default: 0,
            min: 0,
        },

        // Lead status
        status: {
            type: String,
            enum: [
                "APPLIED",
                "IN_PROGRESS",
                "READY_TO_WORK",
                "NOT_RELEVANT",
            ],
            default: "APPLIED",
            index: true,
        },
        callStatus: {
            type: String,
            enum: [
                "PENDING",
                "NOT_CONNECT",
                "NOT_ANSWER",
                "CONNECT",
                "SCHEDULED",
            ],
            default: "PENDING",
            index: true,
        },
        scheduledCallDateAndTime: {
            type: Date,
        },
        // HR who is handling this lead
        assignedHr: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Admin",
            default: null,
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

    },
    {
        timestamps: true,
    }
);

const workerLeadModel = mongoose.model(
    "WorkerLead",
    workerLeadSchema
);

module.exports = workerLeadModel;

