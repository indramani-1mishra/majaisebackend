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
    variantType: {
        type: String,
        enum: ['size', "color", "pack", 'weight', 'voloume'],
    },
    variants: {
        type: [{
            name: String,
            Price: Number,
            discountPrice: Number,
            discount: Number,
            availableQuantity: Number,
        }],

    },
    howtouse: {
        type: String,
        default: ""
    },
    image: [
        {
            url: {
                type: String,
                default: ""
            },
            index: {
                type: Number,
                default: 0
            }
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
