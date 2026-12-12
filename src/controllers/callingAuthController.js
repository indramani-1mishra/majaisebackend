const callingAuthService = require("../services/callingAuthService");

const deviceFrom = (body = {}) => ({
    deviceId: body.deviceId,
    deviceModel: body.deviceModel,
    appVersion: body.appVersion,
});

/** { phone } → sends a WhatsApp OTP. { phone, otp } → { token, refreshToken } (30-day app session). */
const login = async (req, res) => {
    try {
        const { phone, otp } = req.body || {};
        if (phone && otp) {
            const { accessToken, refreshToken } = await callingAuthService.verifyOtp(phone, otp, deviceFrom(req.body));
            return res.status(200).json({
                success: true,
                message: "Logged in successfully",
                token: accessToken,
                refreshToken,
                sessionDays: callingAuthService.SESSION_DAYS,
            });
        }
        if (phone) return res.status(200).json(await callingAuthService.requestOtp(phone));
        throw new Error("Phone number is required");
    } catch (error) {
        res.status(401).json({ success: false, message: error.message || String(error) });
    }
};

const refresh = async (req, res) => {
    try {
        const { accessToken, refreshToken } = await callingAuthService.refresh(req.body?.refreshToken, deviceFrom(req.body));
        res.status(200).json({ success: true, token: accessToken, refreshToken });
    } catch (error) {
        res.status(error.statusCode || 401).json({ success: false, message: error.message });
    }
};

const logout = async (req, res) => {
    await callingAuthService.logout(req.body?.refreshToken);
    res.status(200).json({ success: true, message: "Logged out" });
};

module.exports = { login, refresh, logout };
