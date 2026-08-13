const express = require("express");
const router = express.Router();
const { requestLocation, reportLocation, getLatestLocation, getWorkerDirection, getWorkerLocationHistory, getNearbyPlaces } = require("../controllers/locationController");
const { authMiddleware, isPermission, allowAnyAuth } = require("../middleware/authmiddleware");

// Admin requests a location from worker or client
router.post("/request", authMiddleware, isPermission("location", "create"), requestLocation);

// Admin / assigned user gets the latest saved location for a worker or client
router.get("/latest", allowAnyAuth, getLatestLocation);

// Mobile app reports back location coordinates
router.post("/report", reportLocation);
router.post("/getworkerdirection", authMiddleware, isPermission("location", "view"), getWorkerDirection);
router.get("/getworkerlocationhistory", allowAnyAuth, getWorkerLocationHistory);
router.get("/nearby-places", authMiddleware, isPermission("location", "view"), getNearbyPlaces);
module.exports = router;
