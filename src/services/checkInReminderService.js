const cron = require("node-cron");
const JobCard = require("../modals/jobcartModel");
const Worker = require("../modals/workerModel");
const Service = require("../modals/serviceModel");
const DutyConfirmation = require("../modals/dutyConfirmationModel");
const { sendCallTypeFcmNotification } = require("../utils/fcmService");
const socketUtils = require("../utils/socket");

// Helper: Get scheduled check-in hour and minute in IST
const getScheduledCheckInTime = (jobCard) => {
    if (jobCard.checkInTime && typeof jobCard.checkInTime === "string" && jobCard.checkInTime.includes(":")) {
        const parts = jobCard.checkInTime.split(":");
        return { hours: parseInt(parts[0], 10), minutes: parseInt(parts[1], 10) };
    }
    if (jobCard.checkInTime && jobCard.checkInTime instanceof Date && !isNaN(jobCard.checkInTime.getTime())) {
        const formatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
        const parts = formatter.formatToParts(jobCard.checkInTime);
        const hours = parseInt(parts.find(p => p.type === 'hour').value, 10);
        const minutes = parseInt(parts.find(p => p.type === 'minute').value, 10);
        return { hours, minutes };
    }
    // Fallback: check confirmSlot
    const slot = jobCard.patientDetails?.confirmSlot || "";
    const match = slot.match(/(\d+)(?::(\d+))?\s*(AM|PM)?/i);
    if (match) {
        let hours = parseInt(match[1], 10);
        let minutes = match[2] ? parseInt(match[2], 10) : 0;
        let ampm = match[3] ? match[3].toUpperCase() : null;
        if (ampm === "PM" && hours < 12) hours += 12;
        if (ampm === "AM" && hours === 12) hours = 0;
        return { hours, minutes };
    }
    return { hours: 8, minutes: 0 }; // Default 12-hour morning shift fallback
};

// Helper: Construct today's Date at specific IST hours and minutes
const getTodayISTDateTime = (hours, minutes) => {
    const now = new Date();
    // Get year, month, day in IST
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    });
    const parts = formatter.formatToParts(now);
    const year = parseInt(parts.find(p => p.type === "year").value, 10);
    const month = parseInt(parts.find(p => p.type === "month").value, 10) - 1;
    const day = parseInt(parts.find(p => p.type === "day").value, 10);

    // Create UTC date that represents the exact IST time (IST = UTC + 5:30)
    const utcDate = new Date(Date.UTC(year, month, day, hours - 5, minutes - 30, 0, 0));
    return utcDate;
};

// Helper: Format today's date string "YYYY-MM-DD" in IST
const getTodayISTDateString = () => {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(new Date());
};

const checkAndSendDutyReminders = async () => {
    try {
        const todayDateStr = getTodayISTDateString();
        const now = new Date();

        // 1. Fetch 12-Hour service ObjectIds strictly from Service DB (No character/regex matching)
        const twelveHourServiceIds = await Service.find({ serviceType: "12 hour" }).distinct("_id");

        if (!twelveHourServiceIds || twelveHourServiceIds.length === 0) {
            return;
        }

        // 2. Find all active or assigned 12-hour job cards
        const active12HrJobs = await JobCard.find({
            status: { $in: ["assigned", "ongoing"] },
            "serviceDetails.service": { $in: twelveHourServiceIds },
            "workers.assigned": { $ne: null }
        }).populate("workers.assigned");

        for (const job of active12HrJobs) {
            const worker = job.workers?.assigned;
            if (!worker || !worker.fcmToken) continue;

            // Get scheduled start time for today in IST
            const scheduledTime = getScheduledCheckInTime(job);
            const scheduledStartTime = getTodayISTDateTime(scheduledTime.hours, scheduledTime.minutes);

            // Calculate difference in minutes: (Scheduled - Now)
            const diffMinutes = (scheduledStartTime.getTime() - now.getTime()) / (1000 * 60);

            // We only monitor shifts starting within the next 65 minutes
            if (diffMinutes < -30 || diffMinutes > 65) {
                continue;
            }

            // Find or query duty confirmation record for today
            let dutyRecord = await DutyConfirmation.findOne({
                workerId: worker._id,
                jobId: job._id,
                shiftDate: todayDateStr
            });

            // ── Case A: Exactly ~1 Hour Before Duty (50 to 65 mins before start) ──
            if (diffMinutes >= 50 && diffMinutes <= 65) {
                if (!dutyRecord) {
                    console.log(`[Duty Scheduler] Sending 1-Hour Duty Confirmation Call to ${worker.name} for Job #${job._id}`);

                    // Send high-priority call notification
                    const fcmRes = await sendCallTypeFcmNotification(
                        worker.fcmToken,
                        "Shift Duty Confirmation",
                        `Kya aap aaj ki 12-ghante duty ke liye ready hain for patient ${job.patientDetails?.name || ""}?`,
                        {
                            jobId: job._id.toString(),
                            workerId: worker._id.toString(),
                            patientName: job.patientDetails?.name || "Patient",
                            shiftType: "12hr",
                            scheduledTime: scheduledStartTime.toISOString(),
                            type: "incoming_call",
                            callType: "duty_confirmation"
                        }
                    );

                    dutyRecord = await DutyConfirmation.create({
                        workerId: worker._id,
                        jobId: job._id,
                        shiftDate: todayDateStr,
                        shiftType: "12hr",
                        scheduledStartTime: scheduledStartTime,
                        status: "PENDING",
                        reminders: [{
                            sentAt: new Date(),
                            reminderNumber: 1,
                            fcmMessageId: fcmRes?.messageId || ""
                        }]
                    });
                }
            }

            // ── Case B: Repeated Reminders every ~15 minutes (at T-45, T-30, T-15) ──
            if (dutyRecord && dutyRecord.status === "PENDING" && diffMinutes > 0 && diffMinutes < 50) {
                const lastReminder = dutyRecord.reminders[dutyRecord.reminders.length - 1];
                const minutesSinceLastReminder = lastReminder ? (now.getTime() - new Date(lastReminder.sentAt).getTime()) / (1000 * 60) : 999;

                // Send repeat reminder if >= 13 minutes have passed since last attempt
                if (minutesSinceLastReminder >= 13 && dutyRecord.reminders.length < 4) {
                    const nextReminderNum = dutyRecord.reminders.length + 1;
                    console.log(`[Duty Scheduler] Sending Reminder #${nextReminderNum} to ${worker.name} for Job #${job._id}`);

                    await sendCallTypeFcmNotification(
                        worker.fcmToken,
                        `Reminder #${nextReminderNum}: Shift Duty Confirmation`,
                        `Please confirm your 12-hour duty for patient ${job.patientDetails?.name || ""}. Shift starts in ${Math.round(diffMinutes)} mins.`,
                        {
                            jobId: job._id.toString(),
                            workerId: worker._id.toString(),
                            patientName: job.patientDetails?.name || "Patient",
                            shiftType: "12hr",
                            scheduledTime: scheduledStartTime.toISOString(),
                            reminderNumber: String(nextReminderNum),
                            type: "incoming_call",
                            callType: "duty_confirmation"
                        }
                    );

                    dutyRecord.reminders.push({
                        sentAt: new Date(),
                        reminderNumber: nextReminderNum
                    });
                    await dutyRecord.save();
                }

                // ── Case C: T-15 Minute Escalation to Admin Panel ──
                if (diffMinutes <= 18 && diffMinutes > 0 && !dutyRecord.adminEscalated) {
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
                            shiftStartTime: scheduledStartTime,
                            remindersSent: dutyRecord.reminders.length,
                            message: `⚠️ Worker ${worker.name} has NOT responded to duty reminders. 12-hour shift starts in ~15 minutes!`
                        });
                        dutyRecord.adminEscalated = true;
                        await dutyRecord.save();
                    } catch (sockErr) {
                        console.error("Socket emit failed on unresponsive escalation:", sockErr.message);
                    }
                }
            }
        }
    } catch (error) {
        console.error("Error in checkAndSendDutyReminders scheduler:", error);
    }
};

const startDutyConfirmationScheduler = () => {
    // Run every 5 minutes
    cron.schedule("*/5 * * * *", () => {
        checkAndSendDutyReminders();
    }, {
        scheduled: true,
        timezone: "Asia/Kolkata"
    });

    console.log("Duty Confirmation Scheduler Initialized (Runs every 5 minutes in Asia/Kolkata timezone).");
};

module.exports = {
    startDutyConfirmationScheduler,
    checkAndSendDutyReminders,
    getScheduledCheckInTime
};
