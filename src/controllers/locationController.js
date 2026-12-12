const crypto = require("crypto");
const mongoose = require("mongoose");
const Worker = require("../modals/workerModel");
const Client = require("../modals/clientModel");
const LocationLog = require("../modals/locationLogModel");
const JobCard = require("../modals/jobcartModel");
const { sendSilentFcmMessage, sendFcmNotification } = require("../utils/fcmService");
const socketUtils = require("../utils/socket");
const axios = require("axios");
const { GOOGLE_MAPS_API_KEY } = require('../config/serverConfig');
const { convertCordinateToAddress } = require("../utils/convertAdresstoCordinate");
const getDistance = require("../utils/getDistanse");
const WorkerLocationEvent = require("../modals/workerLocationEventModel");
const WorkerTransactionHistoryRepository = require("../repository/WorkerTransactionHistoryRepo");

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
        const {
            requestId,
            targetId,
            targetType,
            latitude,
            longitude,
            isGpsOn = true,
            permissionState = "ALWAYS"
        } = req.body;

        if (!targetId || !targetType || latitude === undefined || longitude === undefined) {
            return res.status(400).json({ success: false, message: "Missing required fields in request body" });
        }
        let shouldHavelocation = false;

        const latestLog = await LocationLog.findOne({ targetId, targetType })
            .sort({ createdAt: -1 });

        if (!latestLog || latestLog.latitude === undefined || latestLog.longitude === undefined || latestLog.latitude === null || latestLog.longitude === null) {
            shouldHavelocation = true;
        } else {
            const distance = getDistance(
                Number(latestLog.latitude),
                Number(latestLog.longitude),
                Number(latitude),
                Number(longitude)
            );
            console.log("Distance between current location and previous location: ", distance);
            if (isNaN(distance) || distance >= 100) {
                shouldHavelocation = true;
            }
        }

        const finalRequestId = requestId || crypto.randomUUID();

        let address = "";
        if (shouldHavelocation && latitude !== null && longitude !== null) {
            try {
                address = await convertCordinateToAddress(latitude, longitude);
            } catch (geocodeError) {
                console.error("Geocoding failed for coordinates:", latitude, longitude, geocodeError.message);
                address = "";
            }
        }

        // Always update Worker profile locationStatus on every valid heartbeat (even when stationary <100m)
        if (targetType === "Worker" && mongoose.Types.ObjectId.isValid(targetId)) {
            const now = new Date();
            const cleanPerm = ["ALWAYS", "WHILE_USING", "DENIED", "UNKNOWN"].includes(String(permissionState).toUpperCase())
                ? String(permissionState).toUpperCase()
                : "ALWAYS";
            try {
                await Worker.findByIdAndUpdate(targetId, {
                    $set: {
                        latitude: String(latitude),
                        longitude: String(longitude),
                        "locationStatus.status": "ACTIVE",
                        "locationStatus.isGpsOn": Boolean(isGpsOn),
                        "locationStatus.permissionState": cleanPerm,
                        "locationStatus.isCompliant": Boolean(isGpsOn) && cleanPerm === "ALWAYS",
                        "locationStatus.lastLocationFetchedAt": now,
                        "locationStatus.lastUpdatedAt": now,
                        "locationStatus.failureReason": "",
                        "locationStatus.unresolvedEventId": null
                    }
                });

                const openEvents = await WorkerLocationEvent.find({
                    workerId: targetId,
                    status: "UNRESOLVED"
                });
                for (const openEvent of openEvents) {
                    const durationSeconds = Math.round((now - new Date(openEvent.detectedAt)) / 1000);
                    openEvent.status = "RESTORED";
                    openEvent.restoredAt = now;
                    openEvent.durationSeconds = durationSeconds;
                    await openEvent.save();
                    try {
                        const io = socketUtils.getIo();
                        io.to("admin_room").emit("location_violation_restored", {
                            alertId: openEvent._id,
                            workerId: targetId,
                            jobId: openEvent.jobId,
                            detectedAt: openEvent.detectedAt,
                            restoredAt: now,
                            durationSeconds,
                            status: "RESTORED"
                        });
                    } catch (_) { }
                }
            } catch (workerSyncErr) {
                console.error("Worker profile locationStatus sync error:", workerSyncErr.message);
            }
        }

        if (shouldHavelocation) {
            const saved = await LocationLog.create({
                requestId: finalRequestId,
                targetId,
                targetType,
                latitude,
                longitude,
                address,
                requestedBy: req.user ? req.user.id : null
            });

            try {
                const io = socketUtils.getIo();
                io.to("admin_room").emit("location_received", {
                    requestId,
                    targetId,
                    targetType,
                    latitude,
                    longitude,
                    timestamp: saved?.createdAt
                });
            } catch (socketError) {
                console.error("Failed to broadcast location via socket:", socketError.message);
            }

            return res.status(200).json({ success: true, message: "Location reported successfully" });
        }
        else {
            return res.status(200).json({ success: true, message: "Location is same as previous", data: latestLog });
        }
    } catch (error) {
        console.error("Error in reportLocation controller:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

// Helper function to verify if a client/user has access to a worker's location
const canUserAccessWorkerLocation = async (userId, workerId) => {
    try {
        if (!userId || !workerId) return false;

        const client = await Client.findById(userId);
        const userConditions = [{ userId: userId }];

        if (client && client.phone) {
            const phone = client.phone.toString().trim();
            const cleanPhone = phone.replace(/\D/g, "").slice(-10);
            userConditions.push({ "patientDetails.phone": phone });
            if (cleanPhone) {
                userConditions.push({ "patientDetails.phone": cleanPhone });
                userConditions.push({ "patientDetails.phone": new RegExp(cleanPhone + '$') });
            }
        }

        const hasJob = await JobCard.findOne({
            $and: [
                { $or: userConditions },
                {
                    $or: [
                        { "workers.assigned": workerId },
                        { "workers.replaced": workerId },
                        { "workers.interested": workerId }
                    ]
                }
            ]
        });

        return !!hasJob;
    } catch (err) {
        console.error("Error verifying worker access for user:", err);
        return false;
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

        // Check permissions
        if (req.admin) {
            // Admin has full access, proceed
        } else if (req.worker) {
            // Worker can only see their own location
            if (targetType !== 'Worker' || targetId.toString() !== req.worker.id.toString()) {
                return res.status(403).json({ success: false, message: "Access Denied: Workers can only query their own location" });
            }
        } else if (req.user) {
            // Client/User
            if (targetType === 'Client') {
                if (targetId.toString() !== req.user.id.toString()) {
                    return res.status(403).json({ success: false, message: "Access Denied: You cannot query other clients' locations" });
                }
            } else if (targetType === 'Worker') {
                // Check if user has active/assigned or interested job card with this worker
                const hasAssignedJob = await canUserAccessWorkerLocation(req.user.id, targetId);

                if (!hasAssignedJob) {
                    return res.status(403).json({ success: false, message: "Access Denied: This worker is not currently assigned to you" });
                }
            } else {
                return res.status(403).json({ success: false, message: "Access Denied" });
            }
        } else {
            return res.status(401).json({ success: false, message: "Unauthorized" });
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
                timestamp: latestLog.createdAt,
                address: latestLog.address || "N/A"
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

        // Check permissions
        if (req.admin) {
            // Admin has full access, proceed
        } else if (req.worker) {
            // Worker can only see their own location
            if (targetType !== 'Worker' || targetId.toString() !== req.worker.id.toString()) {
                return res.status(403).json({ success: false, message: "Access Denied: Workers can only query their own location" });
            }
        } else if (req.user) {
            // Client/User
            if (targetType === 'Client') {
                if (targetId.toString() !== req.user.id.toString()) {
                    return res.status(403).json({ success: false, message: "Access Denied: You cannot query other clients' locations" });
                }
            } else if (targetType === 'Worker') {
                // Check if user has active/assigned or interested job card with this worker
                const hasAssignedJob = await canUserAccessWorkerLocation(req.user.id, targetId);

                if (!hasAssignedJob) {
                    return res.status(403).json({ success: false, message: "Access Denied: This worker is not currently assigned to you" });
                }
            } else {
                return res.status(403).json({ success: false, message: "Access Denied" });
            }
        } else {
            return res.status(401).json({ success: false, message: "Unauthorized" });
        }

        const query = {
            targetId,
            targetType
        };

        const normalizedDate = typeof date === 'string' && date && date !== 'undefined' && date !== 'null' ? date : null;
        const normalizedStartTime = typeof startTime === 'string' && startTime && startTime !== 'undefined' && startTime !== 'null' ? startTime : null;
        const normalizedEndTime = typeof endTime === 'string' && endTime && endTime !== 'undefined' && endTime !== 'null' ? endTime : null;

        if (normalizedDate) {
            const startOfDay = new Date(`${normalizedDate}T00:00:00+05:30`);
            const endOfDay = new Date(`${normalizedDate}T23:59:59.999+05:30`);

            if (Number.isNaN(startOfDay.getTime()) || Number.isNaN(endOfDay.getTime())) {
                return res.status(400).json({ success: false, message: "Invalid date format" });
            }

            if (normalizedStartTime && normalizedEndTime) {
                const start = new Date(`${normalizedDate}T${normalizedStartTime}:00+05:30`);
                const end = new Date(`${normalizedDate}T${normalizedEndTime}:00+05:30`);

                if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
                    return res.status(400).json({ success: false, message: "Invalid startTime or endTime format" });
                }

                query.createdAt = {
                    $gte: start,
                    $lte: end
                };
            } else {
                query.createdAt = {
                    $gte: startOfDay,
                    $lte: endOfDay
                };
            }
        }

        const logs = await LocationLog.find(query)
            .sort({ createdAt: 1 });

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

const getNearbyPlaces = async (req, res) => {
    try {
        const { latitude, longitude, radius = 500 } = req.query;
        if (!latitude || !longitude) {
            return res.status(400).json({ success: false, message: "latitude and longitude are required" });
        }

        const response = await axios.get(
            `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${latitude},${longitude}&radius=${radius}&key=${GOOGLE_MAPS_API_KEY}`
        );

        if (response.data.status === "OK" || response.data.status === "ZERO_RESULTS") {
            const results = response.data.results || [];
            const places = results.slice(0, 15).map(place => {
                const types = place.types || [];
                let category = "other";
                if (types.includes("hospital") || types.includes("doctor") || types.includes("health") || types.includes("dentist") || types.includes("physiotherapist")) {
                    category = "hospital";
                } else if (types.includes("pharmacy") || types.includes("drugstore")) {
                    category = "pharmacy";
                } else if (types.includes("gas_station")) {
                    category = "gas_station";
                } else if (types.includes("atm") || types.includes("bank") || types.includes("finance")) {
                    category = "atm";
                } else if (types.includes("restaurant") || types.includes("food") || types.includes("cafe") || types.includes("bakery") || types.includes("bar") || types.includes("meal_takeaway")) {
                    category = "restaurant";
                } else if (types.includes("subway_station") || types.includes("transit_station") || types.includes("train_station") || types.includes("bus_station")) {
                    category = "subway_station";
                }
                return {
                    id: place.place_id,
                    name: place.name,
                    lat: place.geometry.location.lat,
                    lng: place.geometry.location.lng,
                    category: category,
                    vicinity: place.vicinity || "Address details unavailable",
                    rating: place.rating || 0,
                    business_status: place.business_status || "OPERATIONAL",
                    icon: place.icon
                };
            });
            return res.status(200).json({ success: true, data: places });
        } else {
            return res.status(400).json({
                success: false,
                message: response.data.error_message || "Failed to search nearby places"
            });
        }
    } catch (error) {
        console.error("Error in getNearbyPlaces controller:", error);
        res.status(500).json({ success: false, message: error.message });
    }
};

const VIOLATION_EVENT_TYPES = [
    "LOCATION_DISABLED",
    "PERMISSION_REVOKED",
    "HEARTBEAT_TIMEOUT",
    "LOCATION_NOT_FETCHED"
];

const emitAdminLocationViolation = (worker, jobCard, eventToBroadcast, eventType) => {
    try {
        const io = socketUtils.getIo();
        const alertPayload = {
            alertId: eventToBroadcast._id,
            workerId: worker._id,
            workerName: worker.name,
            workerPhone: worker.phone,
            jobId: jobCard._id,
            patientName: jobCard.patientDetails?.name || "Patient",
            eventType,
            status: "UNRESOLVED",
            detectedAt: eventToBroadcast.detectedAt,
            lastKnownLocation: eventToBroadcast.lastKnownLocation
        };
        io.to("admin_room").emit("location_violation_alert", alertPayload);
        io.to("admin_room").emit("admin_notification", {
            type: "WORKER_LOCATION_NOT_FETCHED",
            severity: "CRITICAL",
            title: "Worker Location Not Fetching",
            message: `${worker.name || "Worker"}'s location is not getting fetched during ongoing duty for ${jobCard.patientDetails?.name || "Patient"} (${eventType}).`,
            ...alertPayload
        });
    } catch (sockErr) {
        console.error("Socket emission failed for location_violation_alert:", sockErr.message);
    }
};

const recordLocationEvent = async (req, res) => {
    try {
        const { targetId, targetType, jobId, eventType, latitude, longitude, reason, permissionState } = req.body;

        if (!targetId || !eventType || !jobId) {
            return res.status(400).json({
                success: false,
                message: "targetId, jobId, and eventType are required"
            });
        }

        if (!mongoose.Types.ObjectId.isValid(targetId) || !mongoose.Types.ObjectId.isValid(jobId)) {
            return res.status(400).json({
                success: false,
                message: "Valid targetId and jobId are required"
            });
        }

        const worker = await Worker.findById(targetId);
        if (!worker) {
            return res.status(404).json({ success: false, message: "Worker not found" });
        }

        const jobCard = await JobCard.findById(jobId);
        if (!jobCard) {
            return res.status(404).json({ success: false, message: "JobCard not found" });
        }

        let address = "";
        let finalLat = latitude ? Number(latitude) : undefined;
        let finalLng = longitude ? Number(longitude) : undefined;

        // If coordinates were not passed with the event, fetch the latest recorded location
        if (finalLat === undefined || finalLng === undefined) {
            const latestLog = await LocationLog.findOne({ targetId, targetType: targetType || "Worker" })
                .sort({ createdAt: -1 });
            if (latestLog) {
                finalLat = latestLog.latitude;
                finalLng = latestLog.longitude;
                address = latestLog.address || "";
            }
        } else {
            try {
                address = await convertCordinateToAddress(finalLat, finalLng);
            } catch (err) {
                address = "";
            }
        }

        if (VIOLATION_EVENT_TYPES.includes(eventType)) {
            // Check if there is already an active unresolved event for this worker & job
            let existingEvent = await WorkerLocationEvent.findOne({
                workerId: targetId,
                jobId: jobId,
                status: "UNRESOLVED"
            }).sort({ createdAt: -1 });

            let eventToBroadcast;
            if (!existingEvent) {
                existingEvent = await WorkerLocationEvent.create({
                    workerId: targetId,
                    jobId: jobId,
                    eventType,
                    status: "UNRESOLVED",
                    detectedAt: new Date(),
                    lastKnownLocation: {
                        latitude: finalLat,
                        longitude: finalLng,
                        address
                    }
                });
                eventToBroadcast = existingEvent;
            } else {
                eventToBroadcast = existingEvent;
            }

            const now = new Date();
            const statusMap = {
                LOCATION_DISABLED: "GPS_OFF",
                PERMISSION_REVOKED: "PERMISSION_DENIED",
                HEARTBEAT_TIMEOUT: "UNAVAILABLE",
                LOCATION_NOT_FETCHED: "UNAVAILABLE"
            };
            const cleanPerm = ["ALWAYS", "WHILE_USING", "DENIED", "UNKNOWN"].includes(String(permissionState || "").toUpperCase())
                ? String(permissionState).toUpperCase()
                : (eventType === "PERMISSION_REVOKED" ? "DENIED" : (worker.locationStatus?.permissionState || "UNKNOWN"));

            worker.locationStatus = {
                ...(worker.locationStatus?.toObject ? worker.locationStatus.toObject() : (worker.locationStatus || {})),
                status: statusMap[eventType] || "UNAVAILABLE",
                isGpsOn: eventType === "LOCATION_DISABLED" ? false : (worker.locationStatus?.isGpsOn ?? false),
                permissionState: cleanPerm,
                isCompliant: false,
                lastUpdatedAt: now,
                failureReason: reason || `Location unavailable (${eventType}) during ongoing work`,
                unresolvedEventId: eventToBroadcast._id,
                notifiedAdminAt: now
            };
            if (typeof worker.save === "function") {
                await worker.save();
            }

            // Real-time broadcast to Admin Room via Socket.IO
            emitAdminLocationViolation(worker, jobCard, eventToBroadcast, eventType);

            return res.status(200).json({
                success: true,
                message: "Location violation event recorded",
                data: eventToBroadcast
            });
        }
        else if (eventType === "LOCATION_RESTORED") {
            const restoredAt = new Date();
            worker.locationStatus = {
                ...(worker.locationStatus?.toObject ? worker.locationStatus.toObject() : (worker.locationStatus || {})),
                status: "ACTIVE",
                isGpsOn: true,
                permissionState: permissionState || "ALWAYS",
                isCompliant: true,
                lastUpdatedAt: restoredAt,
                lastLocationFetchedAt: restoredAt,
                failureReason: "",
                unresolvedEventId: null
            };
            if (typeof worker.save === "function") {
                await worker.save();
            }

            // Find open unresolved event to close it
            const openEvent = await WorkerLocationEvent.findOne({
                workerId: targetId,
                jobId: jobId,
                status: "UNRESOLVED"
            }).sort({ createdAt: -1 });

            if (openEvent) {
                const durationSeconds = Math.round((restoredAt - new Date(openEvent.detectedAt)) / 1000);

                openEvent.status = "RESTORED";
                openEvent.restoredAt = restoredAt;
                openEvent.durationSeconds = durationSeconds;
                if (finalLat !== undefined && finalLng !== undefined) {
                    openEvent.lastKnownLocation = {
                        latitude: finalLat,
                        longitude: finalLng,
                        address: address || openEvent.lastKnownLocation?.address || ""
                    };
                }
                await openEvent.save();

                // Real-time broadcast to Admin Room
                try {
                    const io = socketUtils.getIo();
                    io.to("admin_room").emit("location_violation_restored", {
                        alertId: openEvent._id,
                        workerId: worker._id,
                        workerName: worker.name,
                        jobId: jobCard._id,
                        detectedAt: openEvent.detectedAt,
                        restoredAt: openEvent.restoredAt,
                        durationSeconds: durationSeconds,
                        status: "RESTORED"
                    });
                } catch (sockErr) {
                    console.error("Socket emission failed for location_violation_restored:", sockErr.message);
                }

                return res.status(200).json({
                    success: true,
                    message: "Location restored event recorded",
                    data: openEvent
                });
            } else {
                return res.status(200).json({
                    success: true,
                    message: "Worker profile location status restored",
                    data: worker.locationStatus
                });
            }
        }

        return res.status(400).json({ success: false, message: `Unknown eventType: ${eventType}` });
    } catch (error) {
        console.error("Error in recordLocationEvent:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

// Always updates Worker profile location status (even when idle/without jobId),
// and auto-alerts Admin Panel if an active ongoing job is present and location fails.
const syncWorkerLocationStatus = async (req, res) => {
    try {
        const rawWorkerId = req.body.workerId || req.body.targetId;
        const {
            isGpsOn = false,
            permissionState = "UNKNOWN",
            locationFetched = true,
            hasNotifications = true,
            canDrawOverlays = true,
            batteryUnrestricted = true,
            canScheduleExactAlarms = true,
            canUseFullScreenIntent = true,
            missingPermissions,
            jobId,
            failureReason = ""
        } = req.body;

        if (!rawWorkerId || !mongoose.Types.ObjectId.isValid(rawWorkerId)) {
            return res.status(400).json({ success: false, message: "Valid workerId is required" });
        }

        const worker = await Worker.findById(rawWorkerId);
        if (!worker) {
            return res.status(404).json({ success: false, message: "Worker not found" });
        }

        const now = new Date();
        const cleanPerm = ["ALWAYS", "WHILE_USING", "DENIED", "UNKNOWN"].includes(String(permissionState).toUpperCase())
            ? String(permissionState).toUpperCase()
            : "UNKNOWN";
        const gpsOn = Boolean(isGpsOn);
        const fetched = locationFetched !== false;
        const notifOk = hasNotifications !== false;
        const overlayOk = canDrawOverlays !== false;
        const batteryOk = batteryUnrestricted !== false;
        const alarmOk = canScheduleExactAlarms !== false;
        const fullScreenOk = canUseFullScreenIntent !== false;

        const derivedMissing = [];
        if (!gpsOn) derivedMissing.push("GPS_OFF");
        if (cleanPerm !== "ALWAYS") derivedMissing.push("LOCATION_ALWAYS");
        if (!notifOk) derivedMissing.push("NOTIFICATIONS");
        if (!overlayOk) derivedMissing.push("DISPLAY_OVER_APPS");
        if (!batteryOk) derivedMissing.push("BATTERY_UNRESTRICTED");
        if (!alarmOk) derivedMissing.push("EXACT_ALARM");
        if (!fullScreenOk) derivedMissing.push("FULL_SCREEN_INTENT");
        if (gpsOn && cleanPerm === "ALWAYS" && !fetched) derivedMissing.push("LOCATION_NOT_FETCHED");

        const incomingMissing = Array.isArray(missingPermissions)
            ? missingPermissions.map(m => String(m).trim()).filter(Boolean)
            : [];
        const finalMissing = [...new Set([...derivedMissing, ...incomingMissing])];

        let computedStatus = "ACTIVE";
        let derivedReason = "";
        let eventType = "LOCATION_RESTORED";

        if (!gpsOn) {
            computedStatus = "GPS_OFF";
            eventType = "LOCATION_DISABLED";
            derivedReason = failureReason || "Device GPS / Location Services turned OFF";
        } else if (cleanPerm !== "ALWAYS") {
            computedStatus = "PERMISSION_DENIED";
            eventType = "PERMISSION_REVOKED";
            derivedReason = failureReason || `Location permission is ${cleanPerm} instead of ALWAYS`;
        } else if (!fetched) {
            computedStatus = "UNAVAILABLE";
            eventType = "LOCATION_NOT_FETCHED";
            derivedReason = failureReason || "GPS location could not be fetched";
        } else if (finalMissing.length > 0) {
            computedStatus = "PERMISSION_DENIED";
            eventType = "PERMISSION_REVOKED";
            derivedReason = failureReason || `Compulsory permission(s) denied/cancelled: ${finalMissing.join(", ")}`;
        }

        const isCompliant = computedStatus === "ACTIVE" && finalMissing.length === 0;

        // Find active ongoing job if not explicitly provided
        let activeJob = null;
        if (jobId && mongoose.Types.ObjectId.isValid(jobId)) {
            activeJob = await JobCard.findById(jobId);
        }
        if (!activeJob) {
            activeJob = await JobCard.findOne({
                "workers.assigned": worker._id,
                status: "ongoing"
            }).sort({ updatedAt: -1 });
        }

        const prevCompliant = worker.locationStatus?.isCompliant !== false;
        const prevMissingStr = Array.isArray(worker.locationStatus?.missingPermissions)
            ? worker.locationStatus.missingPermissions.join(",")
            : "";
        const nextMissingStr = finalMissing.join(",");

        let unresolvedEventId = worker.locationStatus?.unresolvedEventId || null;
        let notifiedAdminAt = worker.locationStatus?.notifiedAdminAt || null;

        if (!isCompliant && activeJob) {
            let existingEvent = await WorkerLocationEvent.findOne({
                workerId: worker._id,
                jobId: activeJob._id,
                status: "UNRESOLVED"
            }).sort({ createdAt: -1 });

            if (!existingEvent) {
                const latestLog = await LocationLog.findOne({ targetId: worker._id, targetType: "Worker" })
                    .sort({ createdAt: -1 });
                existingEvent = await WorkerLocationEvent.create({
                    workerId: worker._id,
                    jobId: activeJob._id,
                    eventType,
                    status: "UNRESOLVED",
                    detectedAt: now,
                    lastKnownLocation: latestLog
                        ? { latitude: latestLog.latitude, longitude: latestLog.longitude, address: latestLog.address || "" }
                        : {}
                });
                emitAdminLocationViolation(worker, activeJob, existingEvent, eventType);
                notifiedAdminAt = now;
            }
            unresolvedEventId = existingEvent._id;
        } else if (isCompliant) {
            unresolvedEventId = null;
            const openEvents = await WorkerLocationEvent.find({
                workerId: worker._id,
                status: "UNRESOLVED"
            });
            for (const openEvent of openEvents) {
                const durationSeconds = Math.round((now - new Date(openEvent.detectedAt)) / 1000);
                openEvent.status = "RESTORED";
                openEvent.restoredAt = now;
                openEvent.durationSeconds = durationSeconds;
                await openEvent.save();
                try {
                    const io = socketUtils.getIo();
                    io.to("admin_room").emit("location_violation_restored", {
                        alertId: openEvent._id,
                        workerId: worker._id,
                        workerName: worker.name,
                        jobId: openEvent.jobId,
                        detectedAt: openEvent.detectedAt,
                        restoredAt: now,
                        durationSeconds,
                        status: "RESTORED"
                    });
                } catch (_) { }
            }
        }

        if (!isCompliant && (!prevCompliant || prevMissingStr !== nextMissingStr)) {
            notifiedAdminAt = now;
        }

        worker.locationStatus = {
            ...(worker.locationStatus?.toObject ? worker.locationStatus.toObject() : (worker.locationStatus || {})),
            status: computedStatus,
            isGpsOn: gpsOn,
            permissionState: cleanPerm,
            hasNotifications: notifOk,
            canDrawOverlays: overlayOk,
            batteryUnrestricted: batteryOk,
            canScheduleExactAlarms: alarmOk,
            canUseFullScreenIntent: fullScreenOk,
            missingPermissions: finalMissing,
            isCompliant,
            lastUpdatedAt: now,
            lastLocationFetchedAt: (isCompliant && fetched)
                ? now
                : (worker.locationStatus?.lastLocationFetchedAt || null),
            failureReason: derivedReason,
            unresolvedEventId,
            notifiedAdminAt
        };
        if (typeof worker.save === "function") {
            await worker.save();
        }

        try {
            const io = socketUtils.getIo();
            const alertMessage = !isCompliant
                ? `🚨 Worker ${worker.name} (${worker.phone || ""}) is NOT providing required data: ${finalMissing.join(", ")}`
                : "";

            io.to("admin_room").emit("worker_location_status_updated", {
                workerId: worker._id,
                workerName: worker.name,
                workerPhone: worker.phone,
                hasOngoingJob: Boolean(activeJob),
                jobId: activeJob?._id || null,
                missingPermissions: finalMissing,
                alertMessage,
                locationStatus: worker.locationStatus
            });

            if (!isCompliant && (!prevCompliant || prevMissingStr !== nextMissingStr)) {
                const violationPayload = {
                    alertType: "COMPULSORY_PERMISSION_DENIED",
                    workerId: worker._id,
                    workerName: worker.name,
                    workerPhone: worker.phone,
                    status: computedStatus,
                    missingPermissions: finalMissing,
                    hasOngoingJob: Boolean(activeJob),
                    jobId: activeJob?._id || null,
                    reason: derivedReason,
                    timestamp: now.toISOString(),
                    message: alertMessage
                };
                io.to("admin_room").emit("worker_permission_violation", violationPayload);
                io.to("admin_room").emit("admin_notification", violationPayload);
            }
        } catch (_) { }

        return res.status(200).json({
            success: true,
            message: "Worker location compliance status updated",
            data: worker.locationStatus
        });
    } catch (error) {
        console.error("Error in syncWorkerLocationStatus:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

const getWorkerLocationStatus = async (req, res) => {
    try {
        const { workerId } = req.params;
        if (!workerId || !mongoose.Types.ObjectId.isValid(workerId)) {
            return res.status(400).json({ success: false, message: "Valid workerId is required" });
        }

        const worker = await Worker.findById(workerId).select(
            "name phone workerId locationStatus isOnline latitude longitude"
        );
        if (!worker) {
            return res.status(404).json({ success: false, message: "Worker not found" });
        }

        const ongoingJob = await JobCard.findOne({
            "workers.assigned": worker._id,
            status: "ongoing"
        }).select("_id status patientDetails.name");

        return res.status(200).json({
            success: true,
            data: {
                workerId: worker._id,
                workerCode: worker.workerId,
                name: worker.name,
                hasOngoingJob: Boolean(ongoingJob),
                ongoingJobId: ongoingJob?._id || null,
                locationStatus: worker.locationStatus || {
                    status: "UNKNOWN",
                    isGpsOn: false,
                    permissionState: "UNKNOWN",
                    isCompliant: true
                }
            }
        });
    } catch (error) {
        console.error("Error in getWorkerLocationStatus:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

const getLocationAlerts = async (req, res) => {
    try {
        const { status, workerId, jobId, page = 1, limit = 20 } = req.query;
        const filter = {};

        if (status && status !== "ALL") {
            filter.status = status;
        }
        if (workerId) {
            filter.workerId = workerId;
        }
        if (jobId) {
            filter.jobId = jobId;
        }

        const skip = (Number(page) - 1) * Number(limit);

        const [alerts, totalCount] = await Promise.all([
            WorkerLocationEvent.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(Number(limit))
                .populate("workerId", "name phone profileImage availableBalance")
                .populate("jobId", "patientDetails serviceDetails status timing")
                .populate("penalty.approvedBy", "name email role"),
            WorkerLocationEvent.countDocuments(filter)
        ]);

        return res.status(200).json({
            success: true,
            data: alerts,
            pagination: {
                total: totalCount,
                page: Number(page),
                limit: Number(limit),
                pages: Math.ceil(totalCount / Number(limit))
            }
        });
    } catch (error) {
        console.error("Error in getLocationAlerts:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

const resolveLocationAlert = async (req, res) => {
    try {
        const { id } = req.params;
        const { action = "RESOLVE", remarks = "" } = req.body;

        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: "Valid alert ID is required" });
        }

        const alert = await WorkerLocationEvent.findById(id);
        if (!alert) {
            return res.status(404).json({ success: false, message: "Location alert not found" });
        }

        alert.status = "RESOLVED";
        alert.penalty.status = action === "WAIVE" ? "WAIVED" : "NONE";
        alert.penalty.remarks = remarks;
        alert.penalty.approvedBy = req.user ? req.user.id : null;
        alert.penalty.approvedAt = new Date();
        await alert.save();

        try {
            const io = socketUtils.getIo();
            io.to("admin_room").emit("location_violation_resolved", {
                alertId: alert._id,
                status: "RESOLVED",
                action,
                remarks
            });
        } catch (_) { }

        return res.status(200).json({
            success: true,
            message: `Alert marked as resolved (${action})`,
            data: alert
        });
    } catch (error) {
        console.error("Error in resolveLocationAlert:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

const approveLocationPenalty = async (req, res) => {
    try {
        const { alertId, amount, remarks } = req.body;

        if (!alertId || !mongoose.Types.ObjectId.isValid(alertId) || !amount || Number(amount) <= 0) {
            return res.status(400).json({ success: false, message: "Valid alertId and positive penalty amount are required" });
        }

        const alert = await WorkerLocationEvent.findById(alertId);
        if (!alert) {
            return res.status(404).json({ success: false, message: "Location alert not found" });
        }

        if (alert.status === "PENALIZED") {
            return res.status(400).json({ success: false, message: "Penalty has already been approved for this alert" });
        }

        const worker = await Worker.findById(alert.workerId);
        if (!worker) {
            return res.status(404).json({ success: false, message: "Worker not found" });
        }

        const penaltyAmount = Number(amount);
        const currentBalance = worker.availableBalance || 0;
        const newBalance = currentBalance - penaltyAmount;

        // 1. Create transaction in WorkerTransactionHistory
        const transaction = await WorkerTransactionHistoryRepository.createTransaction({
            workerId: worker._id,
            jobCardId: alert.jobId,
            amount: penaltyAmount,
            transactionType: "deduction",
            status: "debited",
            balanceAfterTransaction: newBalance,
            remarks: remarks || `Location compliance penalty for Job #${alert.jobId}`
        });

        // 2. Update Worker availableBalance
        worker.availableBalance = newBalance;
        await worker.save();

        // 3. Update alert record
        alert.status = "PENALIZED";
        alert.penalty.amount = penaltyAmount;
        alert.penalty.status = "APPROVED";
        alert.penalty.approvedBy = req.user ? req.user.id : null;
        alert.penalty.transactionId = transaction._id;
        alert.penalty.remarks = remarks || "Penalty approved by Admin for location services non-compliance.";
        alert.penalty.approvedAt = new Date();
        await alert.save();

        // 4. Send FCM Push Notification to Worker
        if (worker.fcmToken) {
            try {
                await sendFcmNotification(
                    worker.fcmToken,
                    {
                        title: "SafeHand Notice: Penalty Deducted",
                        body: `₹${penaltyAmount} penalty was deducted from your wallet due to location non-compliance during shift.`
                    },
                    {
                        type: "PENALTY_DEDUCTION",
                        alertId: alert._id.toString(),
                        jobId: alert.jobId.toString(),
                        amount: penaltyAmount.toString()
                    }
                );
            } catch (fcmErr) {
                console.error("Failed to send FCM penalty notification:", fcmErr.message);
            }
        }

        // 5. Emit real-time Socket update to Admin room
        try {
            const io = socketUtils.getIo();
            io.to("admin_room").emit("location_penalty_approved", {
                alertId: alert._id,
                workerId: worker._id,
                workerName: worker.name,
                jobId: alert.jobId,
                amount: penaltyAmount,
                newBalance: newBalance,
                status: "PENALIZED"
            });
        } catch (_) { }

        return res.status(200).json({
            success: true,
            message: "Penalty approved and deducted from worker wallet successfully",
            data: {
                alert,
                transaction,
                newBalance
            }
        });
    } catch (error) {
        console.error("Error in approveLocationPenalty:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = {
    requestLocation,
    reportLocation,
    getLatestLocation,
    getWorkerDirection,
    getWorkerLocationHistory,
    getNearbyPlaces,
    recordLocationEvent,
    syncWorkerLocationStatus,
    getWorkerLocationStatus,
    getLocationAlerts,
    resolveLocationAlert,
    approveLocationPenalty
};
