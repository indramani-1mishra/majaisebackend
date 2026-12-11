const crypto = require("crypto");
const path = require("path");
const multer = require("multer");
const multerS3 = require("multer-s3");
const s3 = require("../config/awsconfig");
const serverConfig = require("../config/serverConfig");

const MAX_RECORDING_BYTES = 100 * 1024 * 1024; // 100 MB ≈ several hours of compressed call audio

const AUDIO_EXT = new Set([".m4a", ".mp3", ".amr", ".aac", ".wav", ".3gp", ".3gpp", ".ogg", ".opus", ".awb", ".mp4"]);

const isAudio = (file) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    return (file.mimetype || "").startsWith("audio/") || AUDIO_EXT.has(ext);
};

/**
 * Stores one call recording in S3 under call-recordings/<adminId>/ with a random name.
 * Expects `req.recordingCall` (set by the route after checking the call belongs to the caller).
 * Objects are never linked publicly; the app plays them through a short-lived API link.
 */
const recordingUpload = multer({
    storage: multerS3({
        s3,
        bucket: serverConfig.AWS_BUCKET_NAME,
        acl: undefined,
        contentType: multerS3.AUTO_CONTENT_TYPE,
        metadata: (req, file, cb) => cb(null, { admin: String(req.user?.id || ""), call: String(req.recordingCall?._id || "") }),
        key: (req, file, cb) => {
            const ext = path.extname(file.originalname || "").toLowerCase() || ".m4a";
            const name = `${Date.now()}-${crypto.randomBytes(16).toString("hex")}${AUDIO_EXT.has(ext) ? ext : ".m4a"}`;
            cb(null, `call-recordings/${req.user?.id || "unknown"}/${name}`);
        },
    }),
    fileFilter: (req, file, cb) => (isAudio(file) ? cb(null, true) : cb(new Error("Only audio recordings are allowed"), false)),
    limits: { fileSize: MAX_RECORDING_BYTES, files: 1 },
});

module.exports = recordingUpload;
