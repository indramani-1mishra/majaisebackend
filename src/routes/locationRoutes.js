const express = require("express");
const router = express.Router();
const { 
    requestLocation, 
    reportLocation, 
    getLatestLocation, 
    getWorkerDirection, 
    getWorkerLocationHistory, 
    getNearbyPlaces,
    recordLocationEvent,
    getLocationAlerts,
    resolveLocationAlert,
    approveLocationPenalty
} = require("../controllers/locationController");
const { authMiddleware, isPermission, allowAnyAuth } = require("../middleware/authmiddleware");

// Admin requests a location from worker or client
router.post("/request", authMiddleware, isPermission("location", "create"), requestLocation);

// Admin / assigned user gets the latest saved location for a worker or client
router.get("/latest", allowAnyAuth, getLatestLocation);

// Mobile app reports back location coordinates
router.post("/report", reportLocation);

// Mobile app reports location compliance events (GPS turned off, restored, etc.)
router.post("/event", recordLocationEvent);

// Admin views location alerts & violations
router.get("/alerts", authMiddleware, getLocationAlerts);

// Admin resolves/waives an alert
router.post("/alerts/:id/resolve", authMiddleware, resolveLocationAlert);

// Admin approves penalty for a violation
router.post("/penalties/approve", authMiddleware, approveLocationPenalty);

router.post("/getworkerdirection", authMiddleware, isPermission("location", "view"), getWorkerDirection);
router.get("/getworkerlocationhistory", allowAnyAuth, getWorkerLocationHistory);
router.get("/nearby-places", authMiddleware, isPermission("location", "view"), getNearbyPlaces);
module.exports = router;
