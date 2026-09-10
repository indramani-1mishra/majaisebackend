const mongoose = require("mongoose");

const serviceSchema = new mongoose.Schema({

    name: {
        type: String,
        required: true,
        trim: true
    },
    image: {
        type: String,
        required: true
    },
    subCategory: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "ServiceSubCategory",
        required: true
    },
    skillCategory: {
        type: mongoose.Schema.Types.ObjectId,
        default: null
    },
    //  Basic Info
    description: {
        type: String
    },
    features: {
        type: [String],
        default: []
    },
    serviceType: {
        type: String,
        enum: ["12 hour", "24 hour", "one time"]
    },
    customformFileds: [{
        label: String,
        type: String,
        placeholder: String,
        isRequired: Boolean,
        option: [String]
    }],
    //  City-wise Pricing
    cityAndPrice: [
        {
            city: { type: String, required: true },
            price: { type: Number, required: true }
        }
    ],
    skillCategory: {
        type: mongoose.Schema.Types.Mixed,
        default: null
    }


}, { timestamps: true });

module.exports = mongoose.model("Service", serviceSchema);   