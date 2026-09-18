const mongoose = require("mongoose");

const citySchema = new mongoose.Schema(
    {
        cityName: {
            type: String,
            required: [true, "City name is required"],
            trim: true,
            unique: true
        },
        state: {
            type: String,
            trim: true,
            default: "Odisha"
        }
    },
    { timestamps: true }
);

module.exports = mongoose.model("City", citySchema);
