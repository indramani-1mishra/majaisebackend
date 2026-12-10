const express = require("express");
const router = express.Router();
const callTrackingController = require("../controllers/callTrackingController");
const { authMiddleware } = require("../middleware/authmiddleware");

// Used by the SafeHand Calling app. Every route needs a logged-in admin/hr/staff/jrstaff.
router.use(authMiddleware);

router.get("/consent", callTrackingController.getConsent);
router.post("/consent", callTrackingController.giveConsent);
router.delete("/consent", callTrackingController.revokeConsent);

router.post("/sync", callTrackingController.syncCallLogs);
router.post("/after-call", callTrackingController.recordAfterCall);

router.get("/logs", callTrackingController.listCallLogs);              // own, or ?adminId= with performance access
router.get("/logs/lead/:leadId", callTrackingController.listLeadCallLogs);
router.get("/stats", callTrackingController.getCallStats);             // own, or ?adminId= with performance access

module.exports = router;
