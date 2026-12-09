const cron = require("node-cron");
const JobCard = require("../modals/jobcartModel");
const LocationLog = require("../modals/locationLogModel");
const WorkerLocationEvent = require("../modals/workerLocationEventModel");
const socketUtils = require("../utils/socket");
const { sendFcmNotification } = require("../utils/fcmService");

const STALE_LOCATION_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes without a fetched location
let isWatchdogRunning = false;

/**
 * Checks all active/ongoing JobCards and detects workers whose live location
 * is not getting fetched (even if they force-closed app or disabled mobile data).
 */
const checkStaleWorkerLocations = async (now = new Date()) => {
    if (isWatchdogRunning) return { checked: 0, alerted: 0 };
    isWatchdogRunning = true;

    let checked = 0;
    let alerted = 0;

    try {
        const ongoingJobs = await JobCard.find({
            status: "ongoing",
            "workers.assigned": { $ne: null }
        }).populate("workers.assigned");

        for (const job of ongoingJobs) {
            const worker = job.workers?.assigned;
            if (!worker || !worker._id) continue;
            checked++;

            // Wait at least 5 minutes after job became ongoing before flagging missing heartbeat
            const jobAgeRef = job.checkInTime || job.updatedAt || job.createdAt;
            if (jobAgeRef && now.getTime() - new Date(jobAgeRef).getTime() < STALE_LOCATION_THRESHOLD_MS) {
                continue;
            }

            let lastFetchedAt = worker.locationStatus?.lastLocationFetchedAt
                ? new Date(worker.locationStatus.lastLocationFetchedAt)
                : null;

            const latestLog = await LocationLog.findOne({
                targetId: worker._id,
                targetType: "Worker"
            }).sort({ createdAt: -1 });

            if (!lastFetchedAt && latestLog?.createdAt) {
                lastFetchedAt = new Date(latestLog.createdAt);
            }

            const isStale =
                !lastFetchedAt ||
                now.getTime() - lastFetchedAt.getTime() >= STALE_LOCATION_THRESHOLD_MS;

            if (!isStale) continue;

            // Check for existing open unresolved violation for this (worker, job)
            let existingEvent = await WorkerLocationEvent.findOne({
                workerId: worker._id,
                jobId: job._id,
                status: "UNRESOLVED"
            }).sort({ createdAt: -1 });

            if (!existingEvent) {
                existingEvent = await WorkerLocationEvent.create({
                    workerId: worker._id,
                    jobId: job._id,
                    eventType: "LOCATION_NOT_FETCHED",
                    status: "UNRESOLVED",
                    detectedAt: now,
                    lastKnownLocation: latestLog
                        ? {
                              latitude: latestLog.latitude,
                              longitude: latestLog.longitude,
                              address: latestLog.address || ""
                          }
                        : {}
                });

                worker.locationStatus = {
                    ...(worker.locationStatus?.toObject
                        ? worker.locationStatus.toObject()
                        : worker.locationStatus || {}),
                    status: "UNAVAILABLE",
                    isCompliant: false,
                    lastUpdatedAt: now,
                    failureReason: "Location not getting fetched for over 5 minutes during ongoing work",
                    unresolvedEventId: existingEvent._id,
                    notifiedAdminAt: now
                };
                if (typeof worker.save === "function") {
                    await worker.save();
                }

                // Notify Admin Panel in real time
                try {
                    const io = socketUtils.getIo();
                    const payload = {
                        alertId: existingEvent._id,
                        workerId: worker._id,
                        workerName: worker.name,
                        workerPhone: worker.phone,
                        jobId: job._id,
                        patientName: job.patientDetails?.name || "Patient",
                        eventType: "LOCATION_NOT_FETCHED",
                        status: "UNRESOLVED",
                        detectedAt: existingEvent.detectedAt,
                        lastKnownLocation: existingEvent.lastKnownLocation
                    };
                    io.to("admin_room").emit("location_violation_alert", payload);
                    io.to("admin_room").emit("admin_notification", {
                        type: "WORKER_LOCATION_NOT_FETCHED",
                        severity: "CRITICAL",
                        title: "Worker Location Not Getting Fetched",
                        message: `${worker.name || "Worker"}'s location has not been fetched for 5+ minutes during active shift (${job.patientDetails?.name || "Patient"}).`,
                        ...payload
                    });
                } catch (_) {}

                // Notify Worker via urgent FCM push
                if (worker.fcmToken) {
                    try {
                        await sendFcmNotification(
                            worker.fcmToken,
                            {
                                title: "SECURITY POLICY ALERT: Turn On Location",
                                body: "Your location is not getting fetched during active work. This violates SafeHand security policy — Admin has been notified."
                            },
                            {
                                type: "LOCATION_SECURITY_ALERT",
                                jobId: job._id.toString(),
                                workerId: worker._id.toString()
                            }
                        );
                    } catch (_) {}
                }

                alerted++;
            }
        }
    } catch (err) {
        console.error("Error in Location Watchdog Cron:", err.message);
    } finally {
        isWatchdogRunning = false;
    }

    return { checked, alerted };
};

const startLocationWatchdogScheduler = () => {
    console.log("📍 Starting Ongoing-Work Location Health Watchdog (Every 2 Minutes)...");
    cron.schedule("*/2 * * * *", () => {
        checkStaleWorkerLocations();
    });
};

module.exports = {
    STALE_LOCATION_THRESHOLD_MS,
    checkStaleWorkerLocations,
    startLocationWatchdogScheduler
};
