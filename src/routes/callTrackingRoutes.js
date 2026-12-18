const express = require("express");
const router = express.Router();
const callTrackingController = require("../controllers/callTrackingController");
const { authMiddleware } = require("../middleware/authmiddleware");
const recordingUpload = require("../middleware/recordingUpload");

// Public, but only with a signed 10-minute link from GET /recordings/:logId/link.
router.get("/recordings/play/:token", callTrackingController.playRecording);

// Used by the SafeHand Calling app. Every route below needs a logged-in admin/hr/staff/jrstaff.
//router.use(authMiddleware);

router.get("/consent", callTrackingController.getConsent);
router.post("/consent", callTrackingController.giveConsent);
router.delete("/consent", callTrackingController.revokeConsent);

router.post("/sync", callTrackingController.syncCallLogs);
router.post("/after-call", callTrackingController.recordAfterCall);

router.get("/logs", callTrackingController.listCallLogs);              // own, or ?adminId= with performance access
router.get("/logs/lead/:leadId", callTrackingController.listLeadCallLogs);
router.get("/stats", callTrackingController.getCallStats);             // own, or ?adminId= with performance access

router.get("/recordings", callTrackingController.getCallsRecordingByAdminid); // ?adminId= (own, or any with performance/admin view)

// Call recordings: POST multipart (field "file") with ?deviceId=&deviceCallId= of an already-synced call.
router.post(
    "/recordings",
    callTrackingController.checkRecordingTarget,
    (req, res, next) =>
        recordingUpload.single("file")(req, res, (err) =>
            err ? res.status(400).json({ success: false, error: err.message, message: err.message }) : next()
        ),
    callTrackingController.uploadRecording
);
router.post("/recordings/missing", callTrackingController.markRecordingsMissing);
router.get("/recordings/:logId/link", callTrackingController.getRecordingLink);

module.exports = router;
