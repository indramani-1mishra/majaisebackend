const mongoose = require("mongoose");
const DutyConfirmation = require("../modals/dutyConfirmationModel");
const Worker = require("../modals/workerModel");
const JobCard = require("../modals/jobcartModel");
const Service = require("../modals/serviceModel");
const WorkerTransactionHistoryRepository = require("../repository/WorkerTransactionHistoryRepo");
const socketUtils = require("../utils/socket");
const { sendFcmNotification } = require("../utils/fcmService");

// Helper: Get today's date formatted as "YYYY-MM-DD" in Asia/Kolkata
const getTodayISTString = (date = new Date()) => {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(date);
};

// 1. Worker Responds to Duty Confirmation (YES / NO)
const respondToDutyConfirmation = async (req, res) => {
    try {
        const { workerId, jobId, status, reason } = req.body;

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
        const normStatus = String(status).toUpperCase();
        const isYes = ["CONFIRMED", "ONTHEWAY", "YES", "ACCEPTED"].includes(normStatus);
        const isNo = ["DECLINED", "REJECTED", "NO"].includes(normStatus);

        if (!isYes && !isNo) {
            return res.status(400).json({
                success: false,
                message: "Invalid status. Must be CONFIRMED or DECLINED"
            });
        }

        const finalStatus = isYes ? "CONFIRMED" : "DECLINED";

        const worker = await Worker.findById(workerId);
        if (!worker) {
            return res.status(404).json({ success: false, message: "Worker not found" });
        }

        const jobCard = await JobCard.findById(jobId);
        if (!jobCard) {
            return res.status(404).json({ success: false, message: "Job Card not found" });
        }

        const todayDateStr = getTodayISTString();

        // Find existing record for today or create new
        let dutyRecord = await DutyConfirmation.findOne({
            workerId,
            jobId,
            shiftDate: todayDateStr
        });

        if (!dutyRecord) {
            dutyRecord = new DutyConfirmation({
                workerId,
                jobId,
                shiftDate: todayDateStr,
                scheduledStartTime: jobCard.checkInTime || new Date(),
                shiftType: "12hr"
            });
        }

        // Calculate 2 days salary penalty based on daily nurse cost
        const perDayCost = jobCard.perDayNurseCost || (jobCard.monthlyNurseCost ? Math.floor(jobCard.monthlyNurseCost / 30) : 0);
        const twoDaysSalary = perDayCost * 2;

        if (finalStatus === "CONFIRMED") {
            dutyRecord.status = "CONFIRMED";
            dutyRecord.confirmedAt = new Date();
            dutyRecord.needsReplacement = false;
            dutyRecord.declineReason = "";

            // Update slot status on worker if present
            if (Array.isArray(worker.workerBookingSlot)) {
                const slot = worker.workerBookingSlot.find(s => s.jobCardId?.toString() === jobId.toString());
                if (slot) {
                    slot.status = "ontheway";
                    await worker.save();
                }
            }

            await dutyRecord.save();

            // Emit Real-time Socket Event to Admin Room
            try {
                const io = socketUtils.getIo();
                io.to("admin_room").emit("duty_confirmation_update", {
                    alertType: "DUTY_CONFIRMED",
                    dutyId: dutyRecord._id,
                    status: "CONFIRMED",
                    workerId: worker._id,
                    workerName: worker.name,
                    workerPhone: worker.phone,
                    jobId: jobCard._id,
                    patientName: jobCard.patientDetails?.name || "Assigned Patient",
                    patientPhone: jobCard.patientDetails?.phone,
                    confirmedAt: dutyRecord.confirmedAt,
                    needsReplacement: false,
                    message: `✓ Worker ${worker.name} confirmed today's 12-hour duty for Patient ${jobCard.patientDetails?.name || "Patient"}`
                });
            } catch (sockErr) {
                console.error("Socket emit error on duty confirmation:", sockErr.message);
            }

            return res.status(200).json({
                success: true,
                message: "Duty confirmed successfully. Attendance marked as ready.",
                data: dutyRecord
            });
        } else {
            // Worker is DECLINING / NOT COMING
            dutyRecord.status = "DECLINED";
            dutyRecord.declinedAt = new Date();
            dutyRecord.declineReason = reason || "Worker declined attendance on reminder call.";
            dutyRecord.needsReplacement = true;
            dutyRecord.penalty.eligibleAmount = twoDaysSalary;
            dutyRecord.penalty.status = "PENDING_REVIEW";

            await dutyRecord.save();

            // Emit Real-time High Priority Alert to Admin Room
            try {
                const io = socketUtils.getIo();
                io.to("admin_room").emit("duty_confirmation_update", {
                    alertType: "WORKER_NOT_COMING",
                    dutyId: dutyRecord._id,
                    status: "DECLINED",
                    workerId: worker._id,
                    workerName: worker.name,
                    workerPhone: worker.phone,
                    jobId: jobCard._id,
                    patientName: jobCard.patientDetails?.name || "Patient",
                    patientPhone: jobCard.patientDetails?.phone,
                    declinedAt: dutyRecord.declinedAt,
                    declineReason: dutyRecord.declineReason,
                    needsReplacement: true,
                    eligiblePenalty: twoDaysSalary,
                    message: `🚨 Worker ${worker.name} is NOT coming for today's 12-hour duty for Patient ${jobCard.patientDetails?.name || "Patient"}! Immediate replacement required!`
                });
            } catch (sockErr) {
                console.error("Socket emit error on duty refusal:", sockErr.message);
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

// 2. Admin: Get Duty Confirmations with Filtering & Replacement Alerts
const getDutyConfirmations = async (req, res) => {
    try {
        const { date, status, needsReplacement, page = 1, limit = 50 } = req.query;
        const targetDate = date || getTodayISTString();

        const filter = { shiftDate: targetDate };

        if (status && status !== "ALL") {
            filter.status = status;
        }

        if (needsReplacement !== undefined) {
            filter.needsReplacement = needsReplacement === "true";
        }

        const skip = (Number(page) - 1) * Number(limit);

        const [records, total, confirmedCount, declinedCount, pendingCount, replacementCount] = await Promise.all([
            DutyConfirmation.find(filter)
                .sort({ updatedAt: -1 })
                .skip(skip)
                .limit(Number(limit))
                .populate("workerId", "name phone profileImage availableBalance")
                .populate("jobId", "patientDetails serviceDetails status checkInTime checkOutTime"),
            DutyConfirmation.countDocuments(filter),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, status: "CONFIRMED" }),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, status: "DECLINED" }),
            DutyConfirmation.countDocuments({ shiftDate: targetDate, status: "PENDING" }),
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

// 3. Admin: Get Worker Duty Refusal & Compliance Dossier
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

// 4. Admin: Approve or Waive 2-Day Salary Penalty
const approveDutyPenalty = async (req, res) => {
    try {
        const { id } = req.params;
        const { action = "APPROVE", amount, remarks } = req.body;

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

        if (action === "WAIVE") {
            dutyRecord.penalty.status = "WAIVED";
            dutyRecord.penalty.remarks = remarks || "Penalty waived after admin review.";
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
        const penaltyAmount = Number(amount) > 0 ? Number(amount) : (dutyRecord.penalty.eligibleAmount || 0);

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
            remarks: remarks || `2-Day salary penalty for refusing 12-hour duty on ${dutyRecord.shiftDate}`
        });

        // 2. Update Worker balance
        worker.availableBalance = newBalance;
        await worker.save();

        // 3. Update Duty Record
        dutyRecord.penalty.eligibleAmount = penaltyAmount;
        dutyRecord.penalty.status = "APPROVED";
        dutyRecord.penalty.approvedBy = req.user?.id || null;
        dutyRecord.penalty.transactionId = transaction._id;
        dutyRecord.penalty.remarks = remarks || "Penalty approved by Admin for duty refusal.";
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
    getDutyConfirmations,
    getWorkerDutyHistory,
    approveDutyPenalty
};
