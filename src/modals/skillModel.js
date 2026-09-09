const mongoose = require("mongoose");

const skillSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    category: {
        type: String,
<<<<<<< HEAD
        enum: ["GDA BASIC", "GDA ADVANCE", "GDA", "NURSE", "OTHERS"],
=======
        enum: ["GDA BASIC", "GDA ADVANCE", "NURSE", "OTHERS", "GDA"],
>>>>>>> d0a614d648637c5e597c6a976086e6f3a148ec13
        required: true
    },
    isActive: {
        type: Boolean,
        default: true
    }
}, { timestamps: true });

module.exports = mongoose.model("Skill", skillSchema);


