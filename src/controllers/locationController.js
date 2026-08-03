const crypto = require("crypto");
const Worker = require("../modals/workerModel");
const Client = require("../modals/clientModel");
const LocationLog = require("../modals/locationLogModel");
const { sendSilentFcmMessage } = require("../utils/fcmService");
const socketUtils = require("../utils/socket");
const axios = require("axios");
const { GOOGLE_MAPS_API_KEY } = require('../config/serverConfig');
const { convertCordinateToAddress } = require("../utils/convertAdresstoCordinate");

const requestLocation = async (req, res) => {
    try {
        const { targetId, targetType } = req.body;

        if (!targetId || !targetType) {
            return res.status(400).json({ success: false, message: "targetId and targetType are required" });
        }

        if (!['Worker', 'Client'].includes(targetType)) {
            return res.status(400).json({ success: false, message: "Invalid targetType. Must be 'Worker' or 'Client'" });
        }

        let target = null;
        if (targetType === 'Worker') {
            target = await Worker.findById(targetId);
        } else {
            target = await Client.findById(targetId);
        }

        if (!target) {
            return res.status(404).json({ success: false, message: `${targetType} not found` });
        }

        if (!target.fcmToken || target.fcmToken.trim() === "") {
            return res.status(400).json({ success: false, message: "FCM Token not registered for this device. Device is offline." });
        }

        const requestId = crypto.randomUUID();

        // Send silent FCM message to trigger background location fetch
        await sendSilentFcmMessage(target.fcmToken, {
            action: "GET_LOCATION",
            requestId: requestId,
            targetId: targetId.toString(),
            targetType: targetType
        });

        res.status(200).json({
            success: true,
            message: "Location request dispatched successfully",
            data: { requestId }
        });
    } catch (error) {
        console.error("Error in requestLocation controller:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

const reportLocation = async (req, res) => {
    try {
        const { requestId, targetId, targetType, latitude, longitude } = req.body;

        if (!targetId || !targetType || latitude === undefined || longitude === undefined) {
            return res.status(400).json({ success: false, message: "Missing required fields in request body" });
        }

        const finalRequestId = requestId || crypto.randomUUID();

        let address = "";
        if (latitude && longitude) {
            try {
                address = await convertCordinateToAddress(latitude, longitude);
            } catch (geocodeError) {
                console.error("Geocoding failed for coordinates:", latitude, longitude, geocodeError.message);
                address = "";
            }
        }
        // Save location log to database
        const log = await LocationLog.create({
            requestId: finalRequestId,
            targetId,
            targetType,
            latitude,
            longitude,
            address,
            requestedBy: req.user ? req.user.id : null // Set if request has auth user
        });

        // Broadcast coordinates to the active socket Admin Room
        try {
            const io = socketUtils.getIo();
            io.to("admin_room").emit("location_received", {
                requestId,
                targetId,
                targetType,
                latitude,
                longitude,
                timestamp: log.createdAt
            });
        } catch (socketError) {
            console.error("Failed to broadcast location via socket:", socketError.message);
        }

        res.status(200).json({ success: true, message: "Location reported successfully" });
    } catch (error) {
        console.error("Error in reportLocation controller:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

const getLatestLocation = async (req, res) => {
    try {
        const { targetId, targetType } = req.query;

        if (!targetId || !targetType) {
            return res.status(400).json({ success: false, message: "targetId and targetType are required" });
        }

        if (!['Worker', 'Client'].includes(targetType)) {
            return res.status(400).json({ success: false, message: "Invalid targetType. Must be 'Worker' or 'Client'" });
        }

        const latestLog = await LocationLog.findOne({ targetId, targetType })
            .sort({ createdAt: -1 });

        if (!latestLog) {
            return res.status(200).json({ success: true, message: "No location log found", data: null });
        }

        res.status(200).json({
            success: true,
            data: {
                latitude: latestLog.latitude,
                longitude: latestLog.longitude,
                timestamp: latestLog.createdAt
            }
        });
    } catch (error) {
        console.error("Error in getLatestLocation controller:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

const getWorkerDirection = async (req, res) => {
    try {
        const workerlat = req.body.locationdata.workerlat;
        const workerlng = req.body.locationdata.workerlng;
        const currentlat = req.body.locationdata.currentlat;
        const currentlng = req.body.locationdata.currentlng;

        if (!workerlat || !workerlng || !currentlat || !currentlng) {
            return res.status(400).json({ success: false, message: 'missing required fields' });
        }
        if (!GOOGLE_MAPS_API_KEY) {
            return res.status(500).json({ success: false, message: 'internal server error' });
        }
        const url = 'https://routes.googleapis.com/directions/v2:computeRoutes';
        const response = await axios.post(url, {
            origin: {
                location: {
                    latLng: {
                        latitude: Number(currentlat),
                        longitude: Number(currentlng)
                    }
                }
            },
            destination: {
                location: {
                    latLng: {
                        latitude: Number(workerlat),
                        longitude: Number(workerlng)
                    }
                }
            },
            travelMode: 'DRIVE',
            routeModifiers: {
                avoidTolls: false,
                avoidHighways: false,
                avoidFerries: false,
            },
        }, {
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': GOOGLE_MAPS_API_KEY,
                'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.legs'
            }
        });
        const data = await response.data;
        res.status(200).json({ success: true, data: data });
    } catch (error) {
        console.error("Error in getWorkerDirection controller:", error);
        res.status(500).json({ success: false, message: error.message });
    }
}

const getWorkerLocationHistory = async (req, res) => {
    try {
        console.log(req.query);
        const { targetId, targetType, date, startTime, endTime } = req.query;

        if (!targetId || !targetType) {
            return res.status(400).json({ success: false, message: "targetId and targetType are required" });
        }

        if (!['Worker', 'Client'].includes(targetType)) {
            return res.status(400).json({ success: false, message: "Invalid targetType. Must be 'Worker' or 'Client'" });
        }

        const query = {
            targetId,
            targetType
        };
        if (date && date !== undefined) {
            if (startTime && endTime && startTime !== undefined && endTime !== undefined) {
                const start = new Date(`${date}T${startTime}:00+05:30`);
                const end = new Date(`${date}T${endTime}:00+05:30`);
                query.createdAt = {
                    $gte: start,
                    $lte: end
                };
            } else {
                query.createdAt = {
                    $gte: new Date(`${date}T00:00:00+05:30`),
                    $lte: new Date(`${date}T23:59:59.999+05:30`)
                };
            }
        }
        const logs = await LocationLog.find(query)
            .sort({ createdAt: 1 });

        if (!logs) {
            return res.status(200).json({ success: true, message: "No location log found", data: null });
        }


        res.status(200).json({
            success: true,
            data: {
                locations: logs.map(log => ({
                    latitude: log.latitude,
                    longitude: log.longitude,
                    address: log.address || "N/A",
                    timestamp: log.createdAt
                }))
            }
        });
    } catch (error) {
        console.error("Error in getWorkerLocationHistory controller:", error);
        res.status(500).json({ success: false, message: error.message });
    }
}
module.exports = {
    requestLocation,
    reportLocation,
    getLatestLocation,
    getWorkerDirection,
    getWorkerLocationHistory
};
