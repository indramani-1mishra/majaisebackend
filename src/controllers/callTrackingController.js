const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { GetObjectCommand, ListObjectsV2Command } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner")

const callTrackingService = require("../services/callTrackingService");
const { hasUserPermission } = require("../middleware/authmiddleware");
const s3 = require("../config/awsconfig");
const { JWT_SECRET, AWS_BUCKET_NAME } = require("../config/serverConfig");

const { getAdminById } = require("../repository/adminrepository");

const PLAY_LINK_TTL_SECONDS = 10 * 60;

const currentAdmin = (req) => ({ id: req.user?.id || req.user?._id, role: req.user?.role });

const canViewOthers = (user) =>
    hasUserPermission(user, [
        { module: "admin", action: "view" },
        { module: "workerLead", action: "performance" },
    ]);

const canViewLeads = (user) => hasUserPermission(user, [{ module: "workerLead", action: "view" }]);

/** The admin whose data is requested: someone else only with performance access. */
const targetAdminId = (req) => {
    const requested = req.params.adminId || req.query.adminId;
    const me = currentAdmin(req).id;
    if (!requested || String(requested) === String(me)) return me;
    if (!canViewOthers(req.user)) {
        const err = new Error("You don't have permission to view another member's calls");
        err.statusCode = 403;
        throw err;
    }
    return requested;
};

const fail = (res, error) =>
    res.status(error.statusCode || 400).json({ success: false, error: error.message, message: error.message });

const getConsent = async (req, res) => {
    try {
        res.status(200).json({ success: true, data: await callTrackingService.getConsent(currentAdmin(req).id) });
    } catch (error) { fail(res, error); }
};

const giveConsent = async (req, res) => {
    try {
        res.status(200).json({ success: true, data: await callTrackingService.giveConsent(currentAdmin(req).id, req.body || {}) });
    } catch (error) { fail(res, error); }
};

const revokeConsent = async (req, res) => {
    try {
        res.status(200).json({ success: true, data: await callTrackingService.revokeConsent(currentAdmin(req).id) });
    } catch (error) { fail(res, error); }
};

const syncCallLogs = async (req, res) => {
    try {
        const data = await callTrackingService.syncCallLogs(currentAdmin(req), req.body);
        res.status(200).json({ success: true, data, message: "Call logs synced" });
    } catch (error) { fail(res, error); }
};

const recordAfterCall = async (req, res) => {
    try {
        const data = await callTrackingService.recordAfterCall(currentAdmin(req), req.body);
        res.status(200).json({ success: true, data, message: "Call outcome saved" });
    } catch (error) { fail(res, error); }
};

const listCallLogs = async (req, res) => {
    try {
        const data = await callTrackingService.listCallLogs({ ...req.query, adminId: targetAdminId(req), leadId: undefined });
        res.status(200).json({ success: true, data });
    } catch (error) { fail(res, error); }
};

const listLeadCallLogs = async (req, res) => {
    try {
        // With workerLead:view (or as admin) see every caller's calls to this lead; otherwise only your own.
        const adminId = canViewLeads(req.user) ? undefined : currentAdmin(req).id;
        const data = await callTrackingService.listCallLogs({ ...req.query, adminId, leadId: req.params.leadId });
        res.status(200).json({ success: true, data });
    } catch (error) { fail(res, error); }
};

const getCallStats = async (req, res) => {
    try {
        const data = await callTrackingService.getCallStats({ ...req.query, adminId: targetAdminId(req) });
        res.status(200).json({ success: true, data });
    } catch (error) { fail(res, error); }
};

// ── Recordings ───────────────────────────────────────────────────────────────

/** Runs before the upload: the call must exist and belong to the caller, so no stray files reach S3. */
const checkRecordingTarget = async (req, res, next) => {
    try {
        req.recordingCall = await callTrackingService.findOwnCall(
            currentAdmin(req).id,
            req.query.deviceId,
            req.query.deviceCallId
        );
        next();
    } catch (error) { fail(res, error); }
};

const uploadRecording = async (req, res) => {
    try {
        if (!req.file) throw new Error("Recording file is required (field name: file)");
        const data = await callTrackingService.attachRecording(req.recordingCall._id, req.file);
        res.status(200).json({ success: true, data, message: "Recording saved" });
    } catch (error) { fail(res, error); }
};

const markRecordingsMissing = async (req, res) => {
    try {
        const { deviceId, deviceCallIds } = req.body || {};
        const data = await callTrackingService.markRecordingsMissing(currentAdmin(req).id, deviceId, deviceCallIds);
        res.status(200).json({ success: true, data });
    } catch (error) { fail(res, error); }
};

/** A 10-minute link that plays the recording without a login header (for the phone's audio player/browser). */
const getRecordingLink = async (req, res) => {
    try {
        const call = await callTrackingService.getRecordedCall(req.params.logId);
        const isOwner = String(call.admin) === String(currentAdmin(req).id);
        if (!isOwner && !canViewOthers(req.user)) {
            return fail(res, Object.assign(new Error("You don't have permission to play this recording"), { statusCode: 403 }));
        }
        const token = jwt.sign({ typ: "rec-play", cid: String(call._id) }, JWT_SECRET, { expiresIn: PLAY_LINK_TTL_SECONDS });
        res.status(200).json({
            success: true,
            data: { path: `/api/call-tracking/recordings/play/${token}`, expiresIn: PLAY_LINK_TTL_SECONDS },
        });
    } catch (error) { fail(res, error); }
};

/** Streams a recording from S3 for a valid play link. Supports Range so players can seek. */
const playRecording = async (req, res) => {
    let decoded;
    try {
        decoded = jwt.verify(req.params.token, JWT_SECRET);
        if (decoded.typ !== "rec-play") throw new Error("bad link");
    } catch {
        return res.status(401).send("This recording link has expired. Open it again from the app.");
    }
    try {
        const call = await callTrackingService.getRecordedCall(decoded.cid);
        const object = await s3.send(
            new GetObjectCommand({
                Bucket: AWS_BUCKET_NAME,
                Key: call.recording.key,
                ...(req.headers.range ? { Range: req.headers.range } : {}),
            })
        );
        res.status(req.headers.range && object.ContentRange ? 206 : 200);
        res.setHeader("Content-Type", call.recording.mimeType || object.ContentType || "audio/mp4");
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Cache-Control", "private, no-store");
        if (object.ContentLength != null) res.setHeader("Content-Length", object.ContentLength);
        if (object.ContentRange) res.setHeader("Content-Range", object.ContentRange);
        object.Body.on("error", () => res.destroy());
        object.Body.pipe(res);
    } catch (error) {
        if (error?.name === "InvalidRange") return res.status(416).end();
        res.status(error.statusCode || 404).send(error.statusCode ? error.message : "Recording not found");
    }
};

const getCallsRecordingByAdminid = async (req, res) => {
    try {
        const adminId = String(req.query.adminId || "").trim();
        if (!adminId) {
            return res.status(400).json({ success: false, error: "admin id is required", data: [] });
        }
        if (!mongoose.Types.ObjectId.isValid(adminId)) {
            return res.status(400).json({ success: false, error: "invalid admin id format", data: [] });
        }

        try {
            await getAdminById(adminId);
        } catch {
            return res.status(404).json({ success: false, error: "admin not found for this id", data: [] });
        }

        const prefix = `call-recordings/${adminId}/`;
        const command = new ListObjectsV2Command({
            Bucket: AWS_BUCKET_NAME,
            Prefix: prefix,
        });
        const listOfRecordingFiles = await s3.send(command);
        const contents = Array.isArray(listOfRecordingFiles?.Contents) ? listOfRecordingFiles.Contents : [];
        const recordingObjects = contents.filter((file) => file.Key && !file.Key.endsWith("/"));

        if (recordingObjects.length === 0) {
            return res.status(404).json({
                success: false,
                error: "No recording files found for this admin id",
                data: [],
            });
        }

        const files = await Promise.all(
            recordingObjects.map(async (object) => {
                const signedUrl = await getSignedUrl(
                    s3,
                    new GetObjectCommand({
                        Bucket: AWS_BUCKET_NAME,
                        Key: object.Key,
                    }),
                    { expiresIn: 3600 }
                );
                return {
                    Key: object.Key,
                    SignedUrl: signedUrl,
                    filename: object.Key.split("/").pop() || "",
                    size: object.Size || 0,
                    lastModified: object.LastModified || null,
                };
            })
        );

        return res.status(200).json({
            success: true,
            data: files,
            message: "Successfully fetched all recordings",
        });
    } catch (error) {
        return res.status(error?.statusCode || 500).json({
            success: false,
            error: error?.message || "Failed to fetch call recordings",
            data: [],
        });
    }
};

module.exports = {
    checkRecordingTarget,
    uploadRecording,
    markRecordingsMissing,
    getRecordingLink,
    playRecording,
    getConsent,
    giveConsent,
    revokeConsent,
    syncCallLogs,
    recordAfterCall,
    listCallLogs,
    listLeadCallLogs,
    getCallStats,
    getCallsRecordingByAdminid,
};
