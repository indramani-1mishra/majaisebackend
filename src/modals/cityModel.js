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
        }
    },
    { timestamps: true }
);

module.exports = mongoose.model("City", citySchema);
