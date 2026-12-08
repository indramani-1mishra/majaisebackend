const mongoose = require("mongoose");

const rentalEquipmentItem = new mongoose.Schema({
    equipmentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Equipment",
        required: true
    },
    equipmentName: {
        type: String,
        default: ""
    },
    quantity: {
        type: Number,
        default: 1,
        min: 1
    },
    status: {
        type: String,
        enum: ['pending', 'booked', 'active', 'completed', 'returned', 'cancelled'],
        default: 'booked'
    },
    duration: {
        durationType: {
            type: String,
            enum: ['month', 'day'],
            default: 'month'
        },
        durationCount: {
            type: Number,
            default: 1
        }
    },
    rentPrice: {
        type: Number,
        required: true
    },
    basePrice: {
        type: Number,
        default: 0
    },
    offerPrice: {
        type: Number,
        default: null
    },
    isOfferApplied: {
        type: Boolean,
        default: false
    },
    includeGst: {
        type: Boolean,
        default: false
    },
    gstPercentage: {
        type: Number,
        default: 0
    },
    gstAmount: {
        type: Number,
        default: 0
    },
    cgstPercentage: {
        type: Number,
        default: 0
    },
    sgstPercentage: {
        type: Number,
        default: 0
    },
    igstPercentage: {
        type: Number,
        default: 0
    },
    cgstAmount: {
        type: Number,
        default: 0
    },
    sgstAmount: {
        type: Number,
        default: 0
    },
    igstAmount: {
        type: Number,
        default: 0
    },
    hsnnumber: {
        type: String,
        default: ""
    },
    depositAmount: {
        type: Number,
        default: 0
    },
    addedDuringRenewal: {
        type: Boolean,
        default: false
    },
    completedAt: {
        type: Date,
        default: null
    },

}, {
    timestamps: true
});

const rentalEquipmentOrderSchema = new mongoose.Schema({
    rentalOrderNumber: {
        type: String,
        unique: true,
        index: true
    },
    userid: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Client",
        required: true,
        index: true
    },
    items: [rentalEquipmentItem],
    installedPhotos: [{
        name: {
            type: String,
            default: "Equipment Installation",
            trim: true
        },
        photo: {
            type: String,
            required: true,
            trim: true
        },
        uploadedAt: {
            type: Date,
            default: Date.now
        }
    }],
    patientOrFamilyPhoto: {
        type: String,
        default: "",
        trim: true
    },
    orderStatus: {
        type: String,
        enum: ['booked', 'waitingforpayment', 'confirmed', 'ongoing', 'completed', 'returned', 'cancelled'],
        default: 'booked',
        index: true
    },
    paymentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "PaymentTransaction",
        index: true
    },
    clientdetails: {
        name: {
            type: String,
            required: true,
            trim: true,
            minlength: [3, 'Name should be between 3 to 50 chars'],
            maxlength: [50, 'Name should be between 3 to 50 chars']
        },
        phone: {
            type: String,
            required: [true, "Phone number is required"],
            match: [/^[0-9]{10}$/, "Please enter a valid 10-digit phone number"],
            index: true
        },
        email: {
            type: String,
            trim: true,
            lowercase: true,
            match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Please enter a valid email"]
        },
        documents: {
            documentType: {
                type: String,
                enum: ['aadhaar', 'pan', 'other']
            },
            documentNumber: {
                type: String
            },
            documentImages: {
                type: mongoose.Schema.Types.Mixed,
                default: null
            }
        }
    },
    deliveryAddress: {
        billingAddress: { type: String, required: true },
        pincode: { type: String, required: true },
        landmark: { type: String },
        flatnumber: { type: String },
        societyname: { type: String },
        city: { type: String, required: true },
        state: { type: String, trim: true, default: "" }
    },
    paymentStatus: {
        type: String,
        enum: ['paid', 'unpaid', 'partialpaid'],
        default: 'unpaid',
        index: true
    },
    paymentTransaction: [{
        paymentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'PaymentTransaction'
        },
        paidAmount: {
            type: Number,
            required: true
        },
        remainingAmount: {
            type: Number,
            default: 0
        },
        paymentMethod: {
            type: String,
            enum: ['upi', 'cash', 'card', 'cheque', 'netbanking', 'online', 'wallet', 'neft', 'rtgs', 'other'],
            default: 'cash'
        },
        paymentDate: {
            type: Date,
            default: Date.now
        }
    }],
    grandTotal: {
        type: Number,
        required: true
    },
    isAdvanceAmountPaid: {
        type: Boolean,
        default: false
    },
    advanceAmount: {
        type: Number,
        default: 0
    },
    securityDepositAmount: {
        type: Number,
        default: 0
    },
    isSameState: {
        type: Boolean,
        default: true
    },
    gstType: {
        type: String,
        enum: ['CGST_SGST', 'IGST'],
        default: 'CGST_SGST'
    },
    companyGstin: {
        type: String,
        default: "09ABTCS3294F1ZP",
        trim: true
    },
    companyStateCode: {
        type: String,
        default: "09",
        trim: true
    },
    placeOfSupplyState: {
        type: String,
        default: "",
        trim: true
    },
    placeOfSupplyStateCode: {
        type: String,
        default: "",
        trim: true
    },
    paidAmount: {
        type: Number,
        default: 0
    },
    remainingAmount: {
        type: Number,
        required: true
    },
    note: {
        type: String
    },
    rentstartDate: {
        type: Date,
        required: true
    },
    rentEndDate: {
        type: Date,
        required: true
    },
    duration: {
        durationType: {
            type: String,
            enum: ['month', 'day'],
            default: 'month'
        },
        durationCount: {
            type: Number,
            default: 1
        }
    },
    refunddetails: {
        reason: { type: String },
        refundAmount: { type: Number, default: 0 },
        refundDate: { type: Date }
    },
    orderedBy: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    orderedByRole: {
        type: String,
        enum: ["admin", "user"],
        required: true
    },
    agreementPdf: {
        type: String,
        default: null
    },
    renewalHistory: [{
        startDate: {
            type: Date
        },
        endDate: {
            type: Date
        },
        duration: {
            durationType: {
                type: String,
                enum: ['month', 'day']
            },
            durationCount: { type: Number }
        },
        overdueAmountCleared: {
            type: Number,
            default: 0
        },
        renewalCharge: {
            type: Number,
            default: 0
        },
        amountPaid: {
            type: Number
        },
        items: [rentalEquipmentItem],
        transactionId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'PaymentTransaction'
        },
        invoiceId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Invoice',
            default: null
        },
        renewedBy: {
            type: mongoose.Schema.Types.ObjectId,
            default: null
        },
        renewedByRole: {
            type: String,
            enum: ['admin', 'user', 'system'],
            default: 'admin'
        },
        note: {
            type: String,
            default: ""
        },
        renewedAt: {
            type: Date,
            default: Date.now
        }
    }]
}, {
    timestamps: true
});

// Auto-generate human-readable rental order number before validation
rentalEquipmentOrderSchema.pre("validate", function () {
    if (!this.rentalOrderNumber) {
        this.rentalOrderNumber = `SH-RNT-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`;
    }
});

const RentalOrder = mongoose.model('RentalOrder', rentalEquipmentOrderSchema);
module.exports = RentalOrder;