const mongoose = require("mongoose");

const PaymentTransactionSchema = new mongoose.Schema({
    orderId: {
        type: String,
        required: true,
        unique: true,
        index: true
    },
    trackingId: {
        type: String, // Gateway tracking ID returned by CCAvenue
        default: null
    },
    bankRefNo: {
        type: String, // Bank reference number returned
        default: null
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Client",
        required: false
    },
    referenceType: {
        type: String,
        enum: ["JobCard", "ProductOrder", "EquipmentOrder", "Cart", "Enquiry", "DirectPayment", "Order", "RentalOrder", "RentalOrdar"],
        required: true
    },
    referenceId: {
        type: mongoose.Schema.Types.ObjectId,
        required: false
    },
    amount: {
        type: Number,
        required: true
    },
    currency: {
        type: String,
        default: "INR"
    },
    paymentMethod: {
        type: String, // credit_card, debit_card, netbanking, upi, wallet, etc.
        default: null
    },
    cardName: {
        type: String, // HDFC NetBanking, Visa, MasterCard, etc.
        default: null
    },
    status: {
        type: String,
        enum: ["pending", "success", "failure", "aborted", "invalid"],
        default: "pending",
        index: true
    },
    failureMessage: {
        type: String,
        default: null
    },
    gatewayResponse: {
        type: mongoose.Schema.Types.Mixed, // Raw decrypted JSON response for debugging/auditing
        default: null
    },
    gateway: {
        type: String,
        enum: ["ICICI", "KOTAK", "MANUAL"],
        default: "ICICI",
        index: true
    },
    customerName: {
        type: String,
        default: null
    },
    customerPhone: {
        type: String,
        default: null
    },
    customerEmail: {
        type: String,
        default: null
    },
    proofUrl: {
        type: String,
        default: null
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    }
}, { timestamps: true });

module.exports = mongoose.model("PaymentTransaction", PaymentTransactionSchema);
