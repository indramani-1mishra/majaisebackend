const mongoose = require("mongoose");

const LeadCounterSchema = new mongoose.Schema({
    counter: {
        type: Number,
        default: 0,
    },
    staffcounter: {
        type: Number,
        default: 0,
    },
})

const LeadCounter = mongoose.model("LeadCounter", LeadCounterSchema);
module.exports = LeadCounter;