const mongoose = require("mongoose");

/**
 * Records that a calling-team member agreed (or withdrew agreement) to let the
 * SafeHand Calling app read call activity with worker leads from their phone.
 */
const callTrackingConsentSchema = new mongoose.Schema(
    {
        admin: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", required: true, unique: true },
        consented: { type: Boolean, default: false },
        consentVersion: { type: String, default: null },
        consentedAt: { type: Date, default: null },
        revokedAt: { type: Date, default: null },
        deviceId: { type: String, default: null },
        deviceModel: { type: String, default: "" },
        appVersion: { type: String, default: "" },
        lastSyncAt: { type: Date, default: null },
    },
    { timestamps: true }
);

module.exports =
    mongoose.models.CallTrackingConsent ||
    mongoose.model("CallTrackingConsent", callTrackingConsentSchema);
