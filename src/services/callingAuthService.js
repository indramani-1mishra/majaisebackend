const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const adminRepository = require("../repository/adminrepository");
const CallingAppSession = require("../modals/callingAppSessionModel");
const AdminLoginService = require("./AdminLoginAndLogoutService");
const { JWT_SECRET, REFRESH_SECRET } = require("../config/serverConfig");
const { verifyOtp: verifyOtpHash } = require("../utils/jenratesixdigitOtp");

/**
 * Login for the SafeHand Calling mobile app.
 *
 * - Access token: 45 minutes, same claims/secret as the web panel, so every existing
 *   authMiddleware-protected route accepts it.
 * - Refresh token: 30 days and sliding (every refresh starts a new 30 days), stored per
 *   device in CallingAppSession. The web panel's Admin.refreshToken is never touched.
 */

const ACCESS_TTL = "45m";
const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const TOKEN_TYPE = "calling-app";

const sha256 = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");

const authError = (message) => Object.assign(new Error(message), { statusCode: 401 });

const signAccessToken = (admin) =>
    jwt.sign({ id: admin._id, role: admin.role, name: admin.name }, JWT_SECRET, { expiresIn: ACCESS_TTL });

/** New random refresh token bound to a session; returns the token and the hash to store. */
const signRefreshToken = (admin, sessionId) => {
    const jti = crypto.randomBytes(32).toString("hex");
    const token = jwt.sign({ id: admin._id, sid: sessionId, typ: TOKEN_TYPE, jti }, REFRESH_SECRET, {
        expiresIn: `${SESSION_DAYS}d`,
    });
    return { token, tokenHash: sha256(jti) };
};

const assertActive = (admin) => {
    if (!admin) throw authError("Admin not found");
    if (admin.accountStatus !== "active") throw authError("Admin account is not approved. Contact administrator.");
};

const createSession = async (admin, device = {}) => {
    const session = new CallingAppSession({
        admin: admin._id,
        tokenHash: "pending",
        deviceId: device.deviceId || "",
        deviceModel: device.deviceModel || "",
        appVersion: device.appVersion || "",
        expiresAt: new Date(Date.now() + SESSION_MS),
    });
    const { token, tokenHash } = signRefreshToken(admin, session._id.toString());
    session.tokenHash = tokenHash;
    await session.save();
    return { accessToken: signAccessToken(admin), refreshToken: token };
};

/** Step 1 (phone only): same checks, cooldown and WhatsApp OTP as the web panel. */
const requestOtp = (phone) => AdminLoginService.requestforOtp(phone);

/**
 * Step 2: verifies the OTP with the same rules as the web panel (5 attempts, then a
 * 30-minute lock; 10-minute expiry) and opens a 30-day app session.
 */
const verifyOtp = async (phone, otp, device) => {
    if (!phone || !otp) throw new Error("Phone number and OTP are required");

    const admin = await adminRepository.findAdminByPhone(phone, true);
    if (!admin) throw new Error("Admin not found");
    if (admin.accountStatus !== "active") throw new Error("Admin account is not approved. Contact administrator.");

    if (admin.lockUntil && new Date() < admin.lockUntil) {
        const minutesLeft = Math.ceil((admin.lockUntil - new Date()) / 60000);
        throw new Error(`Account locked due to failed attempts. Try again in ${minutesLeft} minutes`);
    }

    // `await` keeps this correct even if the hash check ever becomes async.
    const otpValid = !!admin.otp && (await verifyOtpHash(String(otp), admin.otp)) === true;
    if (!otpValid) {
        const attempts = (admin.loginAttempts || 0) + 1;
        const MAX_ATTEMPTS = 5;
        if (attempts >= MAX_ATTEMPTS) {
            await adminRepository.updateAdmin(admin._id, {
                loginAttempts: attempts,
                lockUntil: new Date(Date.now() + 30 * 60 * 1000),
            });
            throw new Error("Too many failed attempts. Account locked for 30 minutes.");
        }
        await adminRepository.updateAdmin(admin._id, { loginAttempts: attempts });
        throw new Error(`Invalid OTP. ${MAX_ATTEMPTS - attempts} attempts remaining.`);
    }

    if (!admin.otpExpires || new Date() > admin.otpExpires) throw new Error("OTP has expired");

    await adminRepository.updateAdmin(admin._id, {
        otp: null,
        otpExpires: null,
        lastLogin: new Date(),
        loginAttempts: 0,
        lockUntil: null,
    });

    return createSession(admin, device);
};

/**
 * Exchanges a refresh token for a new pair and extends the session by 30 days.
 * Also accepts a web-panel refresh token once, so app users who logged in before this
 * update move to an app session without having to log in again.
 */
const refresh = async (refreshToken, device = {}) => {
    if (!refreshToken) throw authError("Refresh token required");

    let decoded;
    try {
        decoded = jwt.verify(refreshToken, REFRESH_SECRET);
    } catch {
        throw authError("Invalid or expired refresh token");
    }

    if (decoded.typ !== TOKEN_TYPE) {
        // Legacy (web-style) token from an older app version: validate it the old way, then
        // open an app session. The web panel's stored token is left unchanged.
        const admin = await adminRepository.findAdminByRefreshToken(refreshToken);
        if (!admin || admin._id.toString() !== decoded.id) throw authError("Invalid or expired refresh token");
        assertActive(admin);
        return createSession(admin, device);
    }

    const session = await CallingAppSession.findById(decoded.sid);
    if (!session || session.admin.toString() !== decoded.id || session.tokenHash !== sha256(decoded.jti)) {
        throw authError("Session expired. Please log in again.");
    }
    if (session.expiresAt < new Date()) {
        await session.deleteOne();
        throw authError("Session expired. Please log in again.");
    }

    const admin = await adminRepository.getAdminById(decoded.id);
    try {
        assertActive(admin);
    } catch (err) {
        await session.deleteOne();
        throw err;
    }

    const { token, tokenHash } = signRefreshToken(admin, session._id.toString());
    session.tokenHash = tokenHash;
    session.lastUsedAt = new Date();
    session.expiresAt = new Date(Date.now() + SESSION_MS);
    if (device.appVersion) session.appVersion = device.appVersion;
    await session.save();

    return { accessToken: signAccessToken(admin), refreshToken: token };
};

/** Ends this device's session. Never throws: logging out must always succeed on the phone. */
const logout = async (refreshToken) => {
    try {
        const decoded = jwt.decode(refreshToken);
        if (decoded?.typ === TOKEN_TYPE && decoded.sid) {
            await CallingAppSession.deleteOne({ _id: decoded.sid, admin: decoded.id });
        }
    } catch {
        // ignore
    }
};

module.exports = { requestOtp, verifyOtp, refresh, logout, SESSION_DAYS };
