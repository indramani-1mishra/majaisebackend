const mongoose = require("mongoose");

const equipmentSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    pic: { type: String, required: true },
    description: { type: String, required: true },
    keys: [{ type: String }],
    rentPricePerMonth: { type: Number, required: true },
    hsnnumber: { type: String, required: true },
    gstpercentage: { type: Number, required: true },
    finalRentalPricePerMonth: { type: Number, required: true },
    finalpurchasePrice: { type: Number, required: true },
    purchasePrice: { type: Number, required: true },
    bookingAmount: { type: Number, default: 500 },
    isRentable: { type: Boolean, default: true },
    isPurchasable: { type: Boolean, default: true },
    isBoth: { type: Boolean, default: true },
    categoryId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "EquipmentCategory",
        required: true
    },
    rating: { type: Number, default: 0 },
    reviewCount: { type: Number, default: 0 },
    isFeatured: { type: Boolean, default: false },
    isBestseller: { type: Boolean, default: false },
    isNewArrival: { type: Boolean, default: false },

}, { timestamps: true });

module.exports = mongoose.model("Equipment", equipmentSchema);
