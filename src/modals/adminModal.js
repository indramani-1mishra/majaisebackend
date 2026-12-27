const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const adminSchema = new mongoose.Schema({

    // Basic Info
    name: {
        type: String,
        required: true,
        trim: true
    },

    phone: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    password: {
        type: String,
        required: true,
    },
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
    },
    // Roles
    role: {
        type: String,
        enum: [
            "admin",
            "hr",
            "staff",
            "jrstaff"
        ],
        default: "staff"
    },
    managing_City: {
        type: [String],
        default: [],
        index: true
    },
    permissions: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Permissions",
        default: null
    },
    underStaff: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Admin",
            default: null
        }
    ],
    underJrStaff: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Admin",
            default: null
        }
    ],
    // Account Status
    isActive: {
        type: Boolean,
        default: true
    },

    isEmailVerified: {
        type: Boolean,
        default: false
    },

    isPhoneVerified: {
        type: Boolean,
        default: false
    },

    // OTP
    otp: {
        type: String,
        default: null,
        select: false
    },

    otpExpires: {
        type: Date,
        default: null
    },

    lastOtpSentAt: {
        type: Date,
        default: null
    },


    // Login Security
    loginAttempts: {
        type: Number,
        default: 0
    },

    lockUntil: {
        type: Date,
        default: null
    },

    lastLogin: {
        type: Date,
        default: null
    },


    // Tokens
    refreshToken: {
        type: String,
        default: null,
        select: false
    },


    // Tracking
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Admin",
        default: null
    },

    updatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Admin",
        default: null
    },
    image: {
        type: String,
        default: null
    },
    accountStatus: {
        type: String,
        enum: ["pending", "active", "deactivated"],
        default: "pending"
    }

}, { timestamps: true });


adminSchema.pre("save", async function () {
    if (!this.isModified("password")) {
        return;
    }

    const hashPassword = await bcrypt.hash(this.password, 10);

    this.password = hashPassword;
});

const Admin = mongoose.models.Admin || mongoose.model("Admin", adminSchema);
if (!mongoose.models.admin) {
    mongoose.model("admin", adminSchema);
}

module.exports = Admin;