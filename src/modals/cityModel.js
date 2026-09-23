const mongoose = require("mongoose");

const citySchema = new mongoose.Schema(
    {
        cityName: {
            type: String,
            required: [true, "City name is required"],
            trim: true,
            unique: true
        },
        cityImage: {
            type: String,
            default: ""
        },
        index: {
            type: Number,
            default: 0,
            index: true
        }
    },
    { timestamps: true }
);

module.exports = mongoose.model("City", citySchema);
