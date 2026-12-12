const mongoose = require("mongoose");

/**
 * A phone contact saved in the SafeHand Calling app by one team member. Each contact
 * belongs to the person who saved it (`owner`); others never see it in their list.
 */
const savedContactSchema = new mongoose.Schema(
    {
        owner: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", required: true, index: true },
        name: { type: String, required: true, trim: true, maxlength: 120 },
        phone: { type: String, required: true, trim: true }, // last 10 digits
        rawPhone: { type: String, trim: true, default: "" }, // as typed
        note: { type: String, trim: true, default: "", maxlength: 1000 },
        tags: [{ type: String, trim: true, maxlength: 40 }],
        lead: { type: mongoose.Schema.Types.ObjectId, ref: "WorkerLead", default: null },
        lastCalledAt: { type: Date, default: null },
    },
    { timestamps: true }
);

// One entry per number per owner.
savedContactSchema.index({ owner: 1, phone: 1 }, { unique: true });
savedContactSchema.index({ owner: 1, name: 1 });

module.exports = mongoose.models.SavedContact || mongoose.model("SavedContact", savedContactSchema);
