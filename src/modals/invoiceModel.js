const mongoose = require("mongoose");

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: {
      type: Number,
      unique: true,
      index: true
    },
    invoiceType: {
      type: String,
      enum: ["jobcard", "rental", "product"],
      default: "jobcard",
      index: true
    },

    // --- JobCard Service Fields (Optional when invoiceType === 'rental') ---
    jobcard: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "JobCard",
      required: false,
      default: null
    },
    clientPayment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ClientPayment",
      required: false,
      default: null
    },

    // --- Equipment Rental Fields (Optional when invoiceType === 'jobcard') ---
    rentalOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RentalOrder",
      required: false,
      default: null,
      index: true
    },
    paymentTransaction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PaymentTransaction",
      required: false,
      default: null
    },
    rentalInvoiceType: {
      type: String,
      enum: ["advance", "balance", "renewal"],
      default: "advance"
    },
    amountPaid: {
      type: Number,
      default: 0
    },
    remainingBalance: {
      type: Number,
      default: 0
    },

    // --- Common Invoice Fields ---
    invoicepdf: {
      type: String,
      default: ""
    },
    invoiceDate: {
      type: Date,
      default: Date.now
    },
  },
  {
    timestamps: true
  }
);

// Indexes: partialFilterExpression ensures null values for different invoice types don't collide
invoiceSchema.index(
  { jobcard: 1, clientPayment: 1 },
  {
    unique: true,
    partialFilterExpression: {
      jobcard: { $type: "objectId" },
      clientPayment: { $type: "objectId" }
    }
  }
);
invoiceSchema.index(
  { rentalOrder: 1, paymentTransaction: 1 },
  {
    unique: true,
    partialFilterExpression: {
      rentalOrder: { $type: "objectId" },
      paymentTransaction: { $type: "objectId" }
    }
  }
);

// Sequential Invoice Number Generator (Continuous sequence: 101, 102, 103...)
invoiceSchema.pre("save", async function () {
  if (this.isNew && !this.invoiceNumber) {
    const lastInvoice = await mongoose
      .model("Invoice")
      .findOne()
      .sort({ invoiceNumber: -1 });

    this.invoiceNumber = lastInvoice
      ? lastInvoice.invoiceNumber + 1
      : 101;
  }
});

const Invoice = mongoose.model("Invoice", invoiceSchema);

module.exports = Invoice;
