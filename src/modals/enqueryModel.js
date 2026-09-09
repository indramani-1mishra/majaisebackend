const mongoose = require('mongoose');

const enquirySchema = new mongoose.Schema({

    // Enquiry Type
    enquiryType: {
        type: String,
        enum: ["quickEnquery", "urgentEnquery", "serviceEnquery", "incompleteBooking"],
        default: "quickEnquery"
    },
    // added client id to client can tract enquiry status in their dashboard
    client: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Client"
    },

    //  Common Fields (all types)
    name: String,
    email: String,
    phone: String,
    city: String,
    message: String,

    // Urgent ONLY fields
    patientName: {
        type: String,
        required: function () {
            return this.enquiryType === "urgentEnquery";
        }
    },
    age: {
        type: Number,
        required: function () {
            return this.enquiryType === "urgentEnquery";
        }
    },
    height: {
        type: Number,
    },
    weight: {
        type: Number,
    },
    gender: {
        type: String,
        enum: ["Male", "male", "Female", "female", "Other", "other"],

    },
    address: {
        type: String,
        required: function () {
            return this.enquiryType === "urgentEnquery";
        }
    },
    pincode: {
        type: String,
        required: function () {
            return this.enquiryType === "urgentEnquery";
        }
    },
    patientCondition: {
        type: String,
        required: function () {
            return this.enquiryType === "urgentEnquery";
        }
    },
    startDate: {
        type: Date,
        required: function () {
            return this.enquiryType === "urgentEnquery";
        }
    },

    paymentMode: {
        type: String,
        required: function () {
            return this.enquiryType === "urgentEnquery";
        }
    },
    alternateNumber: {
        type: String,
        required: function () {
            return this.enquiryType === "urgentEnquery";
        }
    },
    contactPersonName: {
        type: String,
        required: function () {
            return this.enquiryType === "urgentEnquery";
        }
    },

    // 🔹 Optional (can be used anywhere if needed)
    landmark: String,
    description: String,

    // 🔹 Service ONLY fields
    service: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Service",
        required: function () {
            return this.enquiryType === "serviceEnquery";
        }
    },
    serviceName: {
        type: String,
        required: function () {
            return this.enquiryType === "serviceEnquery";
        }
    },
    enquiryFor: {
        type: String,
        required: function () {
            return this.enquiryType === "serviceEnquery";
        }
    },
    serviceDuration: {
        type: Number,
        min: 7,
        required: function () {
            return this.enquiryType === "serviceEnquery";
        }
    },
    packageType: {
        type: String,
        enum: ["basic", "advance"],

    },
    requestedSkills: {
        type: [String],
        default: []
    },
    skills: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Skill"
    }],
<<<<<<< HEAD
    shortlistedWorker: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Worker",
        default: null
    },
=======
>>>>>>> d0a614d648637c5e597c6a976086e6f3a148ec13
    prefreredReligion: {
        type: String,
        default: ""
    },
    preferredShift: {
        type: String,
        default: ""
    },
    preferredStaff: {
        type: String,
        default: ""
    },
    surgeryHistory: {
        type: String,
        default: ""
    },
    confirmSlot: {
        type: String,
        default: ""
    },
    doctorPrescription: {
        type: String,
        default: ""
    },
    feedback: {
        type: String,
        default: ""
    },


    // 🔹 Status
    status: {
        type: String,
        enum: ["pending", "approved", "rejected"],
        default: "pending"
    },
    location: {
        latitude: { type: Number, default: null },
        longitude: { type: Number, default: null }
    },

    // 🔹 Payment Info
    paymentStatus: {
        type: String,
        enum: ["pending", "paid", "failed", "converted"],
        default: "pending"
    },
    transactionId: {
        type: String,
        default: ""
    },
    proofUrl: {
        type: String,
        default: ""
    },
    paidAmount: {
        type: Number,
        default: 0
    }

}, { timestamps: true });

module.exports = mongoose.model("Enquiry", enquirySchema);