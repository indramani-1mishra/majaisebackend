const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema({
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Product",
    required: false
  },
  equipmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Equipment",
    required: false
  },
  itemType: {
    type: String,
    enum: ["product", "equipment_buy", "equipment_rent"],
    required: true
  },
  quantity: {
    type: Number,
    required: true,
    min: 1
  },
  unitPrice: {
    type: Number,
    required: true
  },
  totalPrice: {
    type: Number,
    required: true
  },
  status: {
    type: String,
    enum: ["pending", "confirmed", "shipped", "delivered", "returned", "cancelled"],
    default: "pending"
  },
  // Rent-specific parameters (Only used when itemType === "equipment_rent")
  rentDetails: {
    startDate: { type: Date },
    endDate: { type: Date },
    durationDays: { type: Number },
    depositAmount: { type: Number },
    // Tracks each time the client renews this rental
    renewalHistory: [
      {
        startDate: { type: Date },
        endDate: { type: Date },
        durationDays: { type: Number },
        amountPaid: { type: Number },
        paymentId: { type: String },
        renewedAt: { type: Date, default: Date.now }
      }
    ]
  }
});

const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Client",
      required: true
    },
    items: [orderItemSchema],
    totalAmount: {
      type: Number,
      required: true
    },
    paymentId: {
      type: String, // Combined Payment ID from Razorpay / CCAvenue / Direct
      required: true
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed"],
      default: "pending"
    },
    shippingAddress: { type: String, required: true },
    city: { type: String, required: true },
    contactNumber: { type: String, required: true },
    pincode: { type: String }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Order", orderSchema);
