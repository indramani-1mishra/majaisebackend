const mongoose = require("mongoose");

const jobCardStaffTrackerSchema = new mongoose.Schema(
    {
        jobCardId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "JobCard",
            required: true,
            index: true
        },
        date: {
            type: String, // "YYYY-MM-DD" in Asia/Kolkata
            required: true,
            match: [/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"],
            index: true
        },
        staffStatus: {
            type: String,
            enum: ["present", "backup", "absent"],
            required: true,
            index: true
        },
        staffName: {
            type: String,
            trim: true,
            default: ""
        },
        isAssignedStaffPresent: {
            type: Boolean,
            required: true,
            default: false
        },
        assignedWorkerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Worker",
            default: null
        },
        shiftTiming: {
            type: String,
            default: "12hr"
        },
        staffCheckInTime: {
            type: String,
            trim: true,
            default: ""
        },
        markedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Admin",
            default: null
        },
        markedByName: {
            type: String,
            trim: true,
            default: ""
        },
        remarks: {
            type: String,
            trim: true,
            default: ""
        },
        whatsappNotified: {
            type: Boolean,
            default: false
        },
        whatsappError: {
            type: String,
            default: ""
        }
    },
    { timestamps: true }
);

// Guarantee max one tracker entry per 12-hour JobCard per calendar day
jobCardStaffTrackerSchema.index({ jobCardId: 1, date: 1 }, { unique: true });
jobCardStaffTrackerSchema.index({ date: 1, staffStatus: 1 });

module.exports = mongoose.model("JobCardStaffTracker", jobCardStaffTrackerSchema);
