const mongoose = require('mongoose');

const jobPostSchema = new mongoose.Schema({
    caption: {
        type: String,
        required: true,
    },
    image: {
        type: String,
    },
    video: {
        type: String,
    },
    services: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Service",
        }
    ],
    skill: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Skill",
        }
    ],
    location: [String],
    interested: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Worker",
            default: null
        }
    ],

}, {
    timestamps: true
});

module.exports = mongoose.model("JobPost", jobPostSchema);