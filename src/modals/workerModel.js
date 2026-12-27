const mongoose = require("mongoose");
const Counter = require("./counterModel");

const workerSchema = new mongoose.Schema({

    name: {
        type: String,
        required: false,
        trim: true
    },

    workerId: {
        type: String,
        index: {
            unique: true,
            partialFilterExpression: { workerId: { $type: "string" } }
        },
        default: null
    },

    photo: {
        type: String,
        default: `https://ui-avatars.com/api/?name=${this.name}&background=random&color=fff`

    },

    phone: {
        type: String,
        required: true,
        unique: true,
        index: true
    },

    email: {
        type: String,
        unique: true,
        sparse: true,
        lowercase: true,
        trim: true
    },

    dob: {
        type: Date,
        required: false
    },

    gender: {
        type: String,
        enum: ["male", "female", "other"]
    },

    city: {
        type: String,
        default: ""
    },

    address: {
        type: String,
        default: ""
    },

    pincode: {
        type: String,
        default: ""
    },

    landmark: {
        type: String,
        default: ""
    },

    state: {
        type: String,
        default: ""
    },

    latitude: {
        type: String,
        default: ""
    },

    longitude: {
        type: String,
        default: ""
    },

    services: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Service"
    }],

    documents: [mongoose.Schema.Types.Mixed],

    isActive: {
        type: Boolean,
        default: true
    },


    isOnline: {
        type: Boolean,
        default: true
    },

    isBusy: {
        type: Boolean,
        default: false,
    },

    refreshToken: {
        type: String,
        default: null
    },
    otp: {
        type: String,
        default: null
    },
    otpExpires: {
        type: Date,
        default: () => Date.now() + 1 * 60 * 1000
    },
    isPhoneVerified: {
        type: Boolean,
        default: false
    },
    role: {
        type: String,
        default: "worker"
    },
    prefer_city: {
        type: [String],
        default: []
    },
    Religion: {
        type: String,
    },
    fcmToken: { type: String, default: "" },
    bankName: { type: String, default: "" },
    accountNumber: { type: String, default: "" },
    ifscCode: { type: String, default: "" },
    accountHolderName: { type: String, default: "" },
    upiId: { type: String, default: "" },
    scanner: { type: String, default: "" },
    alternativeNumber: {
        type: String,
        default: ""
    },
    experience: {
        type: Number,
        default: 0 // in months
    },
    skills: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Skill"
    }],
    applyingFor: {
        type: String,
        enum: ["GDA", "GDA BASIC", "GDA ADVANCE", "NURSE", "OTHERS"],
        default: "OTHERS"
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Admin"
    },
    updatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Admin"
    },
    adminId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Admin"
    },
    availableBalance: {
        type: Number,
        default: 0
    },
    locationStatus: {
        status: {
            type: String,
            enum: ["ACTIVE", "GPS_OFF", "PERMISSION_DENIED", "UNAVAILABLE", "UNKNOWN"],
            default: "UNKNOWN"
        },
        isGpsOn: {
            type: Boolean,
            default: false
        },
        permissionState: {
            type: String,
            enum: ["ALWAYS", "WHILE_USING", "DENIED", "UNKNOWN"],
            default: "UNKNOWN"
        },
        isCompliant: {
            type: Boolean,
            default: true
        },
        lastUpdatedAt: {
            type: Date,
            default: null
        },
        lastLocationFetchedAt: {
            type: Date,
            default: null
        },
        failureReason: {
            type: String,
            default: ""
        },
        missingPermissions: {
            type: [String],
            default: []
        },
        canDrawOverlays: {
            type: Boolean,
            default: true
        },
        batteryUnrestricted: {
            type: Boolean,
            default: true
        },
        hasNotifications: {
            type: Boolean,
            default: true
        },
        canScheduleExactAlarms: {
            type: Boolean,
            default: true
        },
        canUseFullScreenIntent: {
            type: Boolean,
            default: true
        },
        unresolvedEventId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "WorkerLocationEvent",
            default: null
        },
        notifiedAdminAt: {
            type: Date,
            default: null
        }
    },
    workerBookingSlot: {
        type: [
            {
                from: {
                    type: Number,
                    default: 0,
                },

                to: {
                    type: Number,
                    default: 0,
                },

                jobCardId: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "JobCard",
                },

                status: {
                    type: String,
                    enum: ["pending", "ontheway", "working", "rejected", "completed"],
                    default: "pending",
                },

                preCheckInNotified: {
                    type: Boolean,
                    default: false,
                },

                lastNotifiedDate: {
                    type: String,
                    default: "",
                }
            },
        ],

        default: [],
    },

    test: {
        type: Boolean,
        default: false
    },
    testMark: {
        type: Number,
        default: 0
    },
    testResult: {
        type: String,
        enum: ["pass", "fail", ""],
        default: ""
    },
    vcallVerification: {
        type: Boolean,
        default: false
    },
    documentsUpload: {
        type: Boolean,
        default: false
    },
    bankDetails: {
        type: Boolean,
        default: false
    },
    fullWorkerApproved: {
        type: Boolean,
        default: false
    },
    height: {
        type: Number,
        default: 0
    },
    weight: {
        type: Number,
        default: 0
    },
    hightcapitity: {
        type: Number,
        enum: [150, 160, 170, 180, 190, 200]
    },
    weightcapacity: {
        type: Number,
        enum: [60, 70, 80, 90, 100, 110, 120]
    },
    highestQualification: {
        type: String,
        default: ""
    },
    collegeName: {
        type: String,
        default: ""
    },
    registrationNumber: {
        type: String,
        default: ""
    },
    passingYear: {
        type: Number,
        default: null
    },
    experienceRange: {
        type: String,
        default: ""
    },
    employmentStatus: {
        type: String,
        default: ""
    },
    currentOrgName: {
        type: String,
        default: ""
    },
    handledCases: {
        type: [String],
        default: []
    },
    preferredWorkArea: {
        type: [String],
        default: []
    },
    nearbyAreas: {
        type: String,
        default: ""
    },
    timeSlots: {
        type: [String],
        default: []
    },
    emergencyVisits: {
        type: String,
        default: ""
    },
    ownVehicle: {
        type: String,
        default: ""
    },
    maxTravelDistance: {
        type: String,
        default: ""
    },
    ashindstaff: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Admin",
        index: true,
        default: null,
    },
    workerleadId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "WorkerLead",
        index: true,
        default: null,
    },
    sourceOfRecruitment: {
        type: String,
        enum: ["BYWORKERLEAD", "BYWORKER", "BYADMIN"],
        default: "BYWORKERLEAD",
        index: true,
    },





}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

workerSchema.virtual('age').get(function () {
    if (!this.dob) return undefined;
    const diff = Date.now() - this.dob.getTime();
    const ageDate = new Date(diff);
    return Math.abs(ageDate.getUTCFullYear() - 1970);
});


// Helper to generate next sequential workerId
workerSchema.statics.generateWorkerId = async function () {
    const counter = await Counter.findOneAndUpdate(
        { id: "workerId" },
        { $inc: { seq: 1 } },
        { returnDocument: 'after', upsert: true }
    );
    return "0404" + String(counter.seq).padStart(5, "0");
};

// AUTO GENERATE workerId (040400001) ONLY on final admin approval
workerSchema.pre("save", async function () {
    if (this.workerId) return;

    // Only generate workerId when worker has final admin approval
    if (this.fullWorkerApproved === true) {
        try {
            const counter = await Counter.findOneAndUpdate(
                { id: "workerId" },
                { $inc: { seq: 1 } },
                { returnDocument: 'after', upsert: true }
            );

            this.workerId = "0404" + String(counter.seq).padStart(5, "0");
        } catch (error) {
            throw error;
        }
    }
});

// Removed broken password hashing hook as it was missing bcrypt import and password field.
// If password login is needed later, add password field to schema and import bcrypt.

module.exports = mongoose.model("Worker", workerSchema);