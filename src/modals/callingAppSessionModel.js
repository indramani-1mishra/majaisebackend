const mongoose = require("mongoose");

/**
 * A login session of the SafeHand Calling mobile app. Kept separate from the admin web
 * panel's single `Admin.refreshToken`, so logging in on the web never logs the app out
 * (and vice versa), and one person can stay logged in on more than one phone.
 *
 * The refresh token itself is never stored: only a SHA-256 hash of its random `jti`.
 */
const callingAppSessionSchema = new mongoose.Schema(
    {
        admin: { type: mongoose.Schema.Types.ObjectId, ref: "Admin", required: true, index: true },
        tokenHash: { type: String, required: true },
        deviceId: { type: String, default: "" },
        deviceModel: { type: String, default: "" },
        appVersion: { type: String, default: "" },
        lastUsedAt: { type: Date, default: Date.now },
        expiresAt: { type: Date, required: true },
    },
    { timestamps: true }
);

// MongoDB removes a session automatically once it has expired.
callingAppSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports =
    mongoose.models.CallingAppSession || mongoose.model("CallingAppSession", callingAppSessionSchema);
