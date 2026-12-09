const cron = require("node-cron");
const JobCard = require("../modals/jobcartModel");
const Worker = require("../modals/workerModel");
const DutyConfirmation = require("../modals/dutyConfirmationModel");
const { sendCallTypeFcmNotification, sendSilentFcmMessage } = require("../utils/fcmService");
const socketUtils = require("../utils/socket");
const {
    getISTDateString,
    getScheduledCheckInTime,
    resolveTargetShiftWindow,
    getTwelveHourServiceIds,
    formatISTTime
} = require("../utils/dutyTimeHelper");

let isDutySchedulerRunning = false;

/**
 * Dispatches incoming call payload over BOTH Socket.IO (real-time worker room)
 * and high-priority FCM (wakes closed/sleeping devices) so reminders never rely on a single channel.
 */
const dispatchDutyCallAlert = async ({
    worker,
    job,
    dutyRecord,
    shiftDate,
    scheduledStartTime,
    scheduledTimeDisplay,
    reminderNumber,
    title,
    body
}) => {
    const patientName = job.patientDetails?.name || "Patient";
    const serviceName = job.serviceDetails?.service?.name || "12-Hour Care Duty";
    const payload = {
        dutyId: dutyRecord._id.toString(),
        jobId: job._id.toString(),
        workerId: worker._id.toString(),
        shiftDate,
        patientName,
        serviceName,
        shiftType: "12hr",
        scheduledTime: scheduledStartTime.toISOString(),
        scheduledTimeDisplay,
        reminderNumber: String(reminderNumber),
        type: "incoming_call",
        callType: "duty_confirmation"
    };

    try {
        const io = socketUtils.getIo();
        io.to(worker._id.toString()).emit("duty_confirmation_call", {
            ...payload,
            title,
            body
        });
    } catch (sockErr) {
        console.error("Socket emit failed on duty_confirmation_call:", sockErr.message);
    }

    if (worker.fcmToken && worker.fcmToken.trim() !== "") {
        return await sendCallTypeFcmNotification(worker.fcmToken, title, body, payload);
    }
    return null;
};

const dispatchDutyCancelAlert = async ({ worker, jobId, shiftDate, status }) => {
    const cancelPayload = {
        type: "duty_confirmation_cancel",
        jobId: jobId.toString(),
        shiftDate,
        status
    };
    try {
        const io = socketUtils.getIo();
        io.to(worker._id.toString()).emit("duty_confirmation_cancel", cancelPayload);
    } catch (sockErr) {
        console.error("Socket emit failed on duty_confirmation_cancel:", sockErr.message);
    }
    if (worker.fcmToken && worker.fcmToken.trim() !== "") {
        await sendSilentFcmMessage(worker.fcmToken, cancelPayload);
    }
};

const checkAndSendDutyReminders = async () => {
    if (isDutySchedulerRunning) {
        return;
    }
    isDutySchedulerRunning = true;

    try {
        const now = new Date();

        // 1. Fetch 12-Hour service ObjectIds strictly from Service DB (No character/regex matching)
        const twelveHourServiceIds = await getTwelveHourServiceIds();

        if (!twelveHourServiceIds || twelveHourServiceIds.length === 0) {
            return;
        }

        // 2. Find all active or assigned 12-hour job cards
        const active12HrJobs = await JobCard.find({
            status: { $in: ["assigned", "ongoing"] },
            "serviceDetails.service": { $in: twelveHourServiceIds },
            "workers.assigned": { $ne: null }
        })
            .populate("workers.assigned")
            .populate("serviceDetails.service", "name serviceType");

        for (const job of active12HrJobs) {
            const worker = job.workers?.assigned;
            if (!worker) continue;

            // Resolve shift window for today (or upcoming midnight shift)
            const shiftWindow = resolveTargetShiftWindow(job, now, true);
            if (!shiftWindow) {
                // Job hasn't reached serviceStart date yet
                continue;
            }

            const { shiftDate, scheduledStartTime, scheduledTimeDisplay } = shiftWindow;
            const diffMinutes = (scheduledStartTime.getTime() - now.getTime()) / (1000 * 60);

            // Monitor window: from exact T-60 (with tiny 15s jitter tolerance: 60.25m) down to 30m after shift start
            if (diffMinutes < -30 || diffMinutes > 60.25) {
                continue;
            }

            // Look up existing duty confirmation record for this worker, job, and IST shiftDate
            let dutyRecord = await DutyConfirmation.findOne({
                workerId: worker._id,
                jobId: job._id,
                shiftDate: shiftDate
            });

            // Skip all reminder calls if worker ALREADY responded (CONFIRMED / DECLINED) or shift closed (NO_RESPONSE)
            if (dutyRecord && dutyRecord.status !== "PENDING") {
                continue;
            }

            // If JobCard shift time was updated after today's PENDING record was created, resync schedule cleanly
            if (
                dutyRecord &&
                dutyRecord.status === "PENDING" &&
                Math.abs(new Date(dutyRecord.scheduledStartTime).getTime() - scheduledStartTime.getTime()) > 60000
            ) {
                dutyRecord.scheduledStartTime = scheduledStartTime;
                dutyRecord.reminders = [];
                dutyRecord.adminEscalated = false;
                dutyRecord.adminEscalatedAt = undefined;
                await dutyRecord.save();
            }

            // ── Case A: Exact T-60 Minute First Reminder Call (or late recovery if server restarted between T-60 & T-15) ──
            if ((!dutyRecord || (dutyRecord.reminders?.length || 0) === 0) && diffMinutes <= 60.25 && diffMinutes >= 15) {
                if (!dutyRecord) {
                    // Atomically reserve the DutyConfirmation record first so concurrent runs never double-call
                    try {
                        dutyRecord = await DutyConfirmation.create({
                            workerId: worker._id,
                            jobId: job._id,
                            shiftDate: shiftDate,
                            shiftType: "12hr",
                            scheduledStartTime: scheduledStartTime,
                            status: "PENDING",
                            reminders: [{
                                sentAt: now,
                                reminderNumber: 1,
                                fcmMessageId: ""
                            }]
                        });
                    } catch (createErr) {
                        if (createErr?.code === 11000) {
                            // Record was just created concurrently
                            continue;
                        }
                        throw createErr;
                    }
                } else {
                    dutyRecord.reminders.push({
                        sentAt: now,
                        reminderNumber: 1,
                        fcmMessageId: ""
                    });
                    await dutyRecord.save();
                }

                const patientName = job.patientDetails?.name || "Patient";
                console.log(`[Duty Scheduler] Sending T-60 Duty Confirmation Call to ${worker.name} for Job #${job._id} (Shift: ${scheduledTimeDisplay})`);

                const fcmRes = await dispatchDutyCallAlert({
                    worker,
                    job,
                    dutyRecord,
                    shiftDate,
                    scheduledStartTime,
                    scheduledTimeDisplay,
                    reminderNumber: 1,
                    title: "Shift Duty Confirmation",
                    body: `Aaj ${scheduledTimeDisplay} par patient ${patientName} ki 12-hour duty hai. Kya aap duty par aayenge?`
                });

                if (typeof fcmRes === "string" && fcmRes.length > 0 && dutyRecord.reminders?.[0]) {
                    dutyRecord.reminders[0].fcmMessageId = fcmRes;
                    await dutyRecord.save();
                }
                continue;
            }

            // ── Case B: Repeated Reminders every 15 minutes (at T-45, T-30, T-15) while still PENDING ──
            if (dutyRecord && dutyRecord.status === "PENDING" && diffMinutes > 0 && diffMinutes <= 46) {
                const lastReminder = dutyRecord.reminders[dutyRecord.reminders.length - 1];
                const minutesSinceLastReminder = lastReminder
                    ? (now.getTime() - new Date(lastReminder.sentAt).getTime()) / (1000 * 60)
                    : 999;

                if (minutesSinceLastReminder >= 14.5 && dutyRecord.reminders.length < 4) {
                    const nextReminderNum = dutyRecord.reminders.length + 1;
                    const patientName = job.patientDetails?.name || "Patient";
                    console.log(`[Duty Scheduler] Sending Reminder #${nextReminderNum} to ${worker.name} for Job #${job._id}`);

                    const fcmRes = await dispatchDutyCallAlert({
                        worker,
                        job,
                        dutyRecord,
                        shiftDate,
                        scheduledStartTime,
                        scheduledTimeDisplay,
                        reminderNumber: nextReminderNum,
                        title: `Reminder #${nextReminderNum}: Shift Duty Confirmation`,
                        body: `Patient ${patientName} ki 12-hour duty ${Math.max(1, Math.round(diffMinutes))} min mein (${scheduledTimeDisplay}) start hogi. Kripya confirm karein!`
                    });

                    dutyRecord.reminders.push({
                        sentAt: now,
                        reminderNumber: nextReminderNum,
                        fcmMessageId: typeof fcmRes === "string" ? fcmRes : ""
                    });
                    await dutyRecord.save();
                }

                // ── Case C: T-15 Minute Escalation to Admin Panel ──
                if (diffMinutes <= 16 && diffMinutes > 0 && !dutyRecord.adminEscalated) {
                    try {
                        const io = socketUtils.getIo();
                        io.to("admin_room").emit("duty_confirmation_unresponsive", {
                            alertType: "WORKER_UNRESPONSIVE",
                            dutyId: dutyRecord._id,
                            workerId: worker._id,
                            workerName: worker.name,
                            workerPhone: worker.phone,
                            jobId: job._id,
                            patientName: job.patientDetails?.name,
                            patientPhone: job.patientDetails?.phone,
                            shiftDate: shiftDate,
                            shiftStartTime: scheduledStartTime,
                            scheduledTimeDisplay: scheduledTimeDisplay,
                            remindersSent: dutyRecord.reminders.length,
                            message: `⚠️ Worker ${worker.name} has NOT responded to duty reminders. 12-hour shift (${scheduledTimeDisplay}) starts in ~15 minutes!`
                        });
                        dutyRecord.adminEscalated = true;
                        dutyRecord.adminEscalatedAt = now;
                        await dutyRecord.save();
                    } catch (sockErr) {
                        console.error("Socket emit failed on unresponsive escalation:", sockErr.message);
                    }
                }
            }

            // ── Case D: Shift Start Time Reached & Still Pending -> Lock as NO_RESPONSE & Alert Admin ──
            if (dutyRecord && dutyRecord.status === "PENDING" && diffMinutes <= 0) {
                dutyRecord.status = "NO_RESPONSE";
                dutyRecord.needsReplacement = true;
                dutyRecord.lastResponseSource = "SYSTEM";
                await dutyRecord.save();

                try {
                    const io = socketUtils.getIo();
                    io.to("admin_room").emit("duty_confirmation_update", {
                        alertType: "WORKER_NO_RESPONSE",
                        dutyId: dutyRecord._id,
                        status: "NO_RESPONSE",
                        workerId: worker._id,
                        workerName: worker.name,
                        workerPhone: worker.phone,
                        jobId: job._id,
                        patientName: job.patientDetails?.name || "Patient",
                        patientPhone: job.patientDetails?.phone,
                        shiftDate: shiftDate,
                        needsReplacement: true,
                        message: `🚨 Worker ${worker.name} did NOT confirm before shift start (${scheduledTimeDisplay}). Status marked NO_RESPONSE!`
                    });
                } catch (sockErr) {
                    console.error("Socket emit failed on NO_RESPONSE transition:", sockErr.message);
                }

                await dispatchDutyCancelAlert({
                    worker,
                    jobId: job._id,
                    shiftDate,
                    status: "NO_RESPONSE"
                });
            }
        }
    } catch (error) {
        console.error("Error in checkAndSendDutyReminders scheduler:", error);
    } finally {
        isDutySchedulerRunning = false;
    }
};

const startDutyConfirmationScheduler = () => {
    // Run every 1 minute so exact T-60 calls go out right on time (e.g. 2:00 PM for 3:00 PM shift)
    cron.schedule("* * * * *", () => {
        checkAndSendDutyReminders();
    }, {
        scheduled: true,
        timezone: "Asia/Kolkata"
    });

    console.log("Duty Confirmation Scheduler Initialized (Runs every 1 minute in Asia/Kolkata timezone).");
};

module.exports = {
    startDutyConfirmationScheduler,
    checkAndSendDutyReminders,
    getScheduledCheckInTime,
    getISTDateString,
    formatISTTime
};
