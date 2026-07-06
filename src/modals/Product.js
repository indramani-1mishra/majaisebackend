const mongoose = require("mongoose");

const productSchema = new mongoose.Schema({
    subCategoryId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "ProductSubCategory",
        required: true,
        index: true
    },
    name: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        default: ""
    },
    basePrice: {
        type: Number,
        required: true
    },
    discount: {
        type: Number,
        default: 0
    },
    discountPrice: {
        type: Number,
        default: 0
    },
    size: {
        type: String,
        default: "",
    },
    howtouse: {
        type: String,
        default: ""
    },
    availableQuantity: {
        type: Number,
        required: true,
        default: 0
    },
    image: [
        {
            type: String,
            default: ""
        }
    ],
    isBestSeller: {
        type: Boolean,
        default: false
    },
    isNewArrival: {
        type: Boolean,
        default: false
    },
    isFeatured: {
        type: Boolean,
        default: false
    },
    rating: {
        type: Number,
        default: 0
    },
    reviewCount: {
        type: Number,
        default: 0
    }

}, { timestamps: true });

module.exports = mongoose.model("Product", productSchema);
