const mongoose = require("mongoose");

const reviewSchema = new mongoose.Schema({
    clientId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Client",
        required: true
    },
    reviewType: {
        type: String,
        enum: ["product", "worker", "service", "website"],
        required: true
    },
    productId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
        required: function() { return this.reviewType === "product"; }
    },
    workerId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Worker",
        required: function() { return this.reviewType === "worker"; }
    },
    serviceId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Service",
        required: function() { return this.reviewType === "service"; }
    },
    rating: {
        type: Number,
        required: true,
        min: 1,
        max: 5
    },
    reviewText: {
        type: String,
        default: ""
    },
    images: [
        {
            type: String,
            default: ""
        }
    ],
    videos: [
        {
            type: String,
            default: ""
        }
    ]
}, { timestamps: true });

// Indexing for faster querying
reviewSchema.index({ reviewType: 1, productId: 1 });
reviewSchema.index({ reviewType: 1, workerId: 1 });
reviewSchema.index({ reviewType: 1, serviceId: 1 });
reviewSchema.index({ clientId: 1 });

module.exports = mongoose.model("Review", reviewSchema);
