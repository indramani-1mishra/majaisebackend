const mongoose = require("mongoose");
const DutyConfirmation = require("../modals/dutyConfirmationModel");
const Worker = require("../modals/workerModel");
const JobCard = require("../modals/jobcartModel");
const Service = require("../modals/serviceModel");
const WorkerTransactionHistoryRepository = require("../repository/WorkerTransactionHistoryRepo");
const socketUtils = require("../utils/socket");
const { sendFcmNotification, sendSilentFcmMessage } = require("../utils/fcmService");
const {
    getISTDateString,
    resolveTargetShiftWindow,
    getTwelveHourServiceIds,
    formatISTTime
} = require("../utils/dutyTimeHelper");

const VALID_SOURCES = ["CALL_SCREEN", "HOME_CARD", "CALLKIT", "ADMIN", "SYSTEM"];

// 1. Worker Responds to Duty Confirmation (YES / NO)
const respondToDutyConfirmation = async (req, res) => {
    try {
        const { workerId, jobId, status, reason, source } = req.body;

        if (!workerId || !jobId || !status) {
            return res.status(400).json({
                success: false,
                message: "workerId, jobId, and status are required"
            });
        }

        if (!mongoose.Types.ObjectId.isValid(workerId) || !mongoose.Types.ObjectId.isValid(jobId)) {
            return res.status(400).json({
                success: false,
                message: "Valid workerId and jobId ObjectIds are required"
            });
        }

        // Normalize status
        const normStatus = String(status).trim().toUpperCase();
        const isYes = ["CONFIRMED", "ONTHEWAY", "YES", "ACCEPTED"].includes(normStatus);
        const isNo = ["DECLINED", "REJECTED", "NO"].includes(normStatus);

        if (!isYes && !isNo) {
            return res.status(400).json({
                success: false,
                message: "Invalid status. Must be CONFIRMED or DECLINED"
            });
        }

        const finalStatus = isYes ? "CONFIRMED" : "DECLINED";
        const cleanSource = VALID_SOURCES.includes(String(source || "").toUpperCase())
            ? String(source).toUpperCase()
            : "CALL_SCREEN";

        const worker = await Worker.findById(workerId);
        if (!worker) {
            return res.status(404).json({ success: false, message: "Worker not found" });
        }

        const jobCard = await JobCard.findById(jobId);
        if (!jobCard) {
            return res.status(404).json({ success: false, message: "Job Card not found" });
        }

        // Verify worker is actually assigned to this job card
        if (jobCard.workers?.assigned && jobCard.workers.assigned.toString() !== workerId.toString()) {
            return res.status(403).json({
                success: false,
                message: "You are not currently assigned to this job card."
            });
        }

        // Strictly verify 12-hour job card by Service ID (never character matching)
        if (jobCard.serviceDetails?.service) {
            const serviceId = jobCard.serviceDetails.service._id || jobCard.serviceDetails.service;
            const serviceDoc = await Service.findById(serviceId).select("serviceType");
            if (serviceDoc && serviceDoc.serviceType !== "12 hour") {
                return res.status(400).json({
                    success: false,
                    message: "Duty confirmation is only applicable to 12-hour job cards."
                });
            }
        }

        const now = new Date();
        const shiftWindow = resolveTargetShiftWindow(jobCard, now, true);
        if (!shiftWindow) {
            return res.status(400).json({
                success: false,
                message: "This job card has not reached its service start date yet."
            });
        }

        const { shiftDate, scheduledStartTime, scheduledTimeDisplay } = shiftWindow;

        // Enforce business rule: response can ONLY be submitted/changed BEFORE scheduled work hour starts
        if (now.getTime() >= scheduledStartTime.getTime()) {
            return res.status(400).json({
                success: false,
                code: "SHIFT_ALREADY_STARTED",
                message: `Duty response is locked because your shift started at ${scheduledTimeDisplay}.`
            });
        }

        // Find existing record for today or create new
        let dutyRecord = await DutyConfirmation.findOne({
            workerId,
            jobId,
            shiftDate: shiftDate
        });

        if (!dutyRecord) {
            dutyRecord = new DutyConfirmation({
                workerId,
                jobId,
                shiftDate: shiftDate,
                scheduledStartTime: scheduledStartTime,
                shiftType: "12hr"
            });
        } else {
            dutyRecord.scheduledStartTime = scheduledStartTime;
        }

        // Calculate 2 days salary penalty based on daily nurse cost
        const perDayCost = jobCard.perDayNurseCost || (jobCard.monthlyNurseCost ? Math.floor(jobCard.monthlyNurseCost / 30) : 0);
        const twoDaysSalary = perDayCost * 2;
        dutyRecord.lastResponseSource = cleanSource;

        if (finalStatus === "CONFIRMED") {
            dutyRecord.status = "CONFIRMED";
            dutyRecord.confirmedAt = now;
            dutyRecord.needsReplacement = false;
            dutyRecord.declineReason = "";

            if (dutyRecord.penalty && dutyRecord.penalty.status !== "APPROVED") {
                dutyRecord.penalty.eligibleAmount = 0;
                dutyRecord.penalty.status = "NONE";
            }

            // Update slot status on worker if present
            if (Array.isArray(worker.workerBookingSlot)) {
                const slot = worker.workerBookingSlot.find(s => s.jobCardId?.toString() === jobId.toString());
                if (slot) {
                    slot.status = "ontheway";
                    await worker.save();
                }
            }

            await dutyRecord.save();

            // Emit Real-time Socket Event to Admin Room & Worker Room
            try {
                const io = socketUtils.getIo();
                const payload = {
                    alertType: "DUTY_CONFIRMED",
                    dutyId: dutyRecord._id,
                    status: "CONFIRMED",
                    workerId: worker._id,
                    workerName: worker.name,
                    workerPhone: worker.phone,
                    jobId: jobCard._id,
                    shiftDate: shiftDate,
                    scheduledTimeDisplay,
                    patientName: jobCard.patientDetails?.name || "Assigned Patient",
                    patientPhone: jobCard.patientDetails?.phone,
                    confirmedAt: dutyRecord.confirmedAt,
                    needsReplacement: false,
                    source: cleanSource,
                    message: `✓ Worker ${worker.name} confirmed today's 12-hour duty (${scheduledTimeDisplay}) for Patient ${jobCard.patientDetails?.name || "Patient"}`
                };
                io.to("admin_room").emit("duty_confirmation_update", payload);
                io.to(worker._id.toString()).emit("worker_duty_confirmation_updated", payload);
                io.to(worker._id.toString()).emit("duty_confirmation_cancel", {
                    type: "duty_confirmation_cancel",
                    jobId: jobCard._id.toString(),
                    shiftDate: shiftDate,
                    status: payload.status
                });
            } catch (sockErr) {
                console.error("Socket emit error on duty confirmation:", sockErr.message);
            }

            // Send silent push so any still-ringing CallKit / notifications stop immediately
            if (worker.fcmToken) {
                sendSilentFcmMessage(worker.fcmToken, {
                    type: "duty_confirmation_cancel",
                    jobId: jobCard._id.toString(),
                    shiftDate: shiftDate,
                    status: "CONFIRMED"
                }).catch(() => {});
            }

            return res.status(200).json({
                success: true,
                message: "Duty confirmed successfully. Attendance marked as going.",
                data: dutyRecord
            });
        } else {
            // Worker is DECLINING / NOT COMING
            dutyRecord.status = "DECLINED";
            dutyRecord.declinedAt = now;
            dutyRecord.declineReason = reason || "Worker declined attendance before duty start.";
            dutyRecord.needsReplacement = true;
            if (!dutyRecord.penalty) dutyRecord.penalty = {};
            if (dutyRecord.penalty.status !== "APPROVED") {
                dutyRecord.penalty.eligibleAmount = twoDaysSalary;
                dutyRecord.penalty.status = "PENDING_REVIEW";
            }

            if (Array.isArray(worker.workerBookingSlot)) {
                const slot = worker.workerBookingSlot.find(s => s.jobCardId?.toString() === jobId.toString());
                if (slot && slot.status === "ontheway") {
                    slot.status = "assigned";
                    await worker.save();
                }
            }

            await dutyRecord.save();

            // Emit Real-time High Priority Alert to Admin Room & Worker Room
            try {
                const io = socketUtils.getIo();
                const payload = {
                    alertType: "WORKER_NOT_COMING",
                    dutyId: dutyRecord._id,
                    status: "DECLINED",
                    workerId: worker._id,
                    workerName: worker.name,
                    workerPhone: worker.phone,
                    jobId: jobCard._id,
                    shiftDate: shiftDate,
                    scheduledTimeDisplay,
                    patientName: jobCard.patientDetails?.name || "Patient",
                    patientPhone: jobCard.patientDetails?.phone,
                    declinedAt: dutyRecord.declinedAt,
                    declineReason: dutyRecord.declineReason,
                    needsReplacement: true,
                    eligiblePenalty: twoDaysSalary,
                    source: cleanSource,
                    message: `🚨 Worker ${worker.name} is NOT coming for today's 12-hour duty (${scheduledTimeDisplay}) for Patient ${jobCard.patientDetails?.name || "Patient"}! Immediate replacement required!`
                };
                io.to("admin_room").emit("duty_confirmation_update", payload);
                io.to(worker._id.toString()).emit("worker_duty_confirmation_updated", payload);
                io.to(worker._id.toString()).emit("duty_confirmation_cancel", {
                    type: "duty_confirmation_cancel",
                    jobId: jobCard._id.toString(),
                    shiftDate: shiftDate,
                    status: payload.status
                });
            } catch (sockErr) {
                console.error("Socket emit error on duty refusal:", sockErr.message);
            }

            if (worker.fcmToken) {
                sendSilentFcmMessage(worker.fcmToken, {
                    type: "duty_confirmation_cancel",
                    jobId: jobCard._id.toString(),
                    shiftDate: shiftDate,
                    status: "DECLINED"
                }).catch(() => {});
            }

            return res.status(200).json({
                success: true,
                message: "Duty refusal recorded. Replacement alert sent to admin.",
                data: dutyRecord
            });
        }
    } catch (error) {
        console.error("Error in respondToDutyConfirmation:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

// 2. Worker App: Get Today's 12-Hour Job Duties & Confirmation Status for Home Dashboard Box
const getWorkerTodayDuties = async (req, res) => {
    try {
        const { workerId } = req.params;

        if (!workerId || !mongoose.Types.ObjectId.isValid(workerId)) {
            return res.status(400).json({ success: false, message: "Valid workerId ObjectId is required" });
        }

        const twelveHourServiceIds = await getTwelveHourServiceIds();
        if (!twelveHourServiceIds || twelveHourServiceIds.length === 0) {
            return res.status(200).json({
                success: true,
                serverTime: new Date().toISOString(),
                data: []
            });
        }

        const active12HrJobs = await JobCard.find({
            status: { $in: ["assigned", "ongoing"] },
            "workers.assigned": workerId,
            "serviceDetails.service": { $in: twelveHourServiceIds }
        }).populate("serviceDetails.service", "name serviceType");

        const now = new Date();
        const items = [];

        for (const job of active12HrJobs) {
            const shiftWindow = resolveTargetShiftWindow(job, now, true);
            if (!shiftWindow) {
                // Future serviceStart
                continue;
            }

            const {
                shiftDate,
                scheduledStartTime,
                scheduledEndTime,
                scheduledTimeDisplay,
                scheduledEndTimeDisplay,
                isDuringDutyHour
            } = shiftWindow;
            const dutyRecord = await DutyConfirmation.findOne({
                workerId,
                jobId: job._id,
                shiftDate
            });

            const canChange = now.getTime() < scheduledStartTime.getTime();
            const currentStatus = dutyRecord
                ? dutyRecord.status
                : (canChange ? "PENDING" : "NO_RESPONSE");

            items.push({
                jobId: job._id.toString(),
                dutyId: dutyRecord ? dutyRecord._id.toString() : null,
                shiftDate,
                shiftType: "12hr",
                serviceName: job.serviceDetails?.service?.name || "12-Hour Care Service",
                patientName: job.patientDetails?.name || "Assigned Patient",
                patientCity: job.patientDetails?.city || "",
                patientAddress: job.patientDetails?.address || "",
                scheduledStartTime: scheduledStartTime.toISOString(),
                scheduledEndTime: scheduledEndTime.toISOString(),
                scheduledTimeDisplay,
                scheduledEndTimeDisplay,
                isDuringDutyHour,
                status: currentStatus,
                canChange,
                confirmedAt: dutyRecord?.confirmedAt || null,
                declinedAt: dutyRecord?.declinedAt || null,
                declineReason: dutyRecord?.declineReason || "",
                needsReplacement: dutyRecord?.needsReplacement || false
            });
        }

        return res.status(200).json({
            success: true,
            serverTime: now.toISOString(),
            data: items
        });
    } catch (error) {
        console.error("Error in getWorkerTodayDuties:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

// 3. Admin: Get Duty Confirmations with Filtering & Replacement Alerts
const getDutyConfirmations = async (req, res) => {
    try {
        const { date, shiftDate, status, needsReplacement, page = 1, limit = 50 } = req.query;
        const targetDate = date || shiftDate || getISTDateString();

        const filter = { shiftDate: targetDate };

        if (status && status !== "ALL") {
            filter.status = status;
        }

        if (needsReplacement !== undefined) {
            filter.needsReplacement = needsReplacement === "true";
        }

        const skip = (Number(page) - 1) * Number(limit);

        const [records, total, confirmedCount, declinedCount, pendingCount, noResponseCount, replacementCount] = await Promise.all([
            DutyConfirmation.find(filter)
                .sort({ updatedAt: -1 })
                .skip(skip)
                .limit(Number(limit))
                .populate("workerId", "name phone profileImage photo availableBalance")
                .populate("jobId", "patientDetails serviceDetails status checkInTime checkOutTime"),
            DutyConfirmation.countDocuments(filter),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, status: "CONFIRMED" }),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, status: "DECLINED" }),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, status: "PENDING" }),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, status: "NO_RESPONSE" }),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, needsReplacement: true })
        ]);

        return res.status(200).json({
            success: true,
            data: records,
            stats: {
                date: targetDate,
                total,
                confirmedCount,
                declinedCount,
                pendingCount,
                noResponseCount,
                replacementCount
            },
            pagination: {
                page: Number(page),
                limit: Number(limit),
                pages: Math.ceil(total / Number(limit))
            }
        });
    } catch (error) {
        console.error("Error in getDutyConfirmations:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

// 4. Admin: Quick Stats Endpoint
const getDutyConfirmationStats = async (req, res) => {
    try {
        const targetDate = req.query.date || req.query.shiftDate || getISTDateString();
        const [total, confirmed, declined, pending, noResponse, needsReplacement] = await Promise.all([
            DutyConfirmation.countDocuments({ shiftDate: targetDate }),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, status: "CONFIRMED" }),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, status: "DECLINED" }),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, status: "PENDING" }),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, status: "NO_RESPONSE" }),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, needsReplacement: true })
        ]);

        return res.status(200).json({
            success: true,
            data: {
                shiftDate: targetDate,
                total,
                confirmed,
                declined,
                pending,
                noResponse,
                needsReplacement
            }
        });
    } catch (error) {
        console.error("Error in getDutyConfirmationStats:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

// 5. Admin: Get Worker Duty Refusal & Compliance Dossier
const getWorkerDutyHistory = async (req, res) => {
    try {
        const { workerId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(workerId)) {
            return res.status(400).json({ success: false, message: "Valid workerId is required" });
        }

        const [history, refusalCount, totalCount] = await Promise.all([
            DutyConfirmation.find({ workerId })
                .sort({ shiftDate: -1 })
                .populate("jobId", "patientDetails serviceDetails"),
            DutyConfirmation.countDocuments({ workerId, status: "DECLINED" }),
            DutyConfirmation.countDocuments({ workerId })
        ]);

        return res.status(200).json({
            success: true,
            data: {
                totalDuties: totalCount,
                refusalCount,
                complianceRate: totalCount > 0 ? Math.round(((totalCount - refusalCount) / totalCount) * 100) : 100,
                history
            }
        });
    } catch (error) {
        console.error("Error in getWorkerDutyHistory:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

// 6. Admin: Approve or Waive 2-Day Salary Penalty
const approveDutyPenalty = async (req, res) => {
    try {
        const { id } = req.params;
        const { action = "APPROVE", approved, amount, customAmount, remarks, adminRemarks } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: "Valid DutyConfirmation ID is required" });
        }

        const dutyRecord = await DutyConfirmation.findById(id);
        if (!dutyRecord) {
            return res.status(404).json({ success: false, message: "Duty confirmation record not found" });
        }

        if (dutyRecord.penalty.status === "APPROVED") {
            return res.status(400).json({ success: false, message: "Penalty has already been approved for this duty record" });
        }

        const isWaive = action === "WAIVE" || approved === false;
        const finalRemarks = remarks || adminRemarks;

        if (isWaive) {
            dutyRecord.penalty.status = "WAIVED";
            dutyRecord.penalty.remarks = finalRemarks || "Penalty waived after admin review.";
            dutyRecord.penalty.approvedBy = req.user?.id || null;
            dutyRecord.penalty.reviewedAt = new Date();
            await dutyRecord.save();

            return res.status(200).json({
                success: true,
                message: "Penalty waived successfully",
                data: dutyRecord
            });
        }

        // Action is APPROVE
        const overrideAmount = amount ?? customAmount;
        const penaltyAmount = Number(overrideAmount) > 0 ? Number(overrideAmount) : (dutyRecord.penalty.eligibleAmount || 0);

        if (penaltyAmount <= 0) {
            return res.status(400).json({ success: false, message: "A positive penalty amount is required" });
        }

        const worker = await Worker.findById(dutyRecord.workerId);
        if (!worker) {
            return res.status(404).json({ success: false, message: "Worker not found" });
        }

        const currentBalance = worker.availableBalance || 0;
        const newBalance = currentBalance - penaltyAmount;

        // 1. Create Transaction in WorkerTransactionHistory
        const transaction = await WorkerTransactionHistoryRepository.createTransaction({
            workerId: worker._id,
            jobCardId: dutyRecord.jobId,
            amount: penaltyAmount,
            transactionType: "deduction",
            status: "debited",
            balanceAfterTransaction: newBalance,
            remarks: finalRemarks || `2-Day salary penalty for refusing 12-hour duty on ${dutyRecord.shiftDate}`
        });

        // 2. Update Worker balance
        worker.availableBalance = newBalance;
        await worker.save();

        // 3. Update Duty Record
        dutyRecord.penalty.eligibleAmount = penaltyAmount;
        dutyRecord.penalty.status = "APPROVED";
        dutyRecord.penalty.approvedBy = req.user?.id || null;
        dutyRecord.penalty.transactionId = transaction._id;
        dutyRecord.penalty.remarks = finalRemarks || "Penalty approved by Admin for duty refusal.";
        dutyRecord.penalty.reviewedAt = new Date();
        await dutyRecord.save();

        // 4. Send FCM Push Notification to Worker
        if (worker.fcmToken) {
            try {
                await sendFcmNotification(
                    worker.fcmToken,
                    {
                        title: "SafeHand: Penalty Deduction Notice",
                        body: `₹${penaltyAmount} (2-day salary equivalent) was deducted from your wallet due to unapproved duty absence on ${dutyRecord.shiftDate}.`
                    },
                    {
                        type: "DUTY_PENALTY_DEDUCTION",
                        dutyId: dutyRecord._id.toString(),
                        jobId: dutyRecord.jobId.toString(),
                        amount: penaltyAmount.toString()
                    }
                );
            } catch (fcmErr) {
                console.error("Failed to send FCM penalty notification:", fcmErr.message);
            }
        }

        return res.status(200).json({
            success: true,
            message: `2-Day salary penalty of ₹${penaltyAmount} deducted successfully`,
            data: {
                dutyRecord,
                transaction,
                newBalance
            }
        });
    } catch (error) {
        console.error("Error in approveDutyPenalty:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = {
    respondToDutyConfirmation,
    getWorkerTodayDuties,
    getDutyConfirmations,
    getDutyConfirmationStats,
    getWorkerDutyHistory,
    approveDutyPenalty
};
