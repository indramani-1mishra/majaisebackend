const ClientRepository = require("../repository/ClientRepository");
const JobCard = require("../modals/jobcartModel");
const ClientPayment = require("../modals/clientPayment");
const { createInvoiceService } = require("./invoiceService");
const jobCartRepository = require("../repository/jobcartRepository");
const getdate = require("../utils/getCurrentDate");

const calculatePerDaySalary = (workerMonthlyCost, date) => {
    const attendanceDate = date || getdate();
    const [day, month, year] = attendanceDate.split("/");
    const totaldaysInthisMonth = new Date(year, month, 0).getDate();
    const perdaySalary = Math.floor(workerMonthlyCost / totaldaysInthisMonth);
    return perdaySalary;
}

const extendDate = async (data) => {
    const { jobCardId, days, reason } = data;
    console.log("this is extend data", jobCardId, days, reason);

    if (!jobCardId) {
        throw new Error("JobCard ID is required");
    }
    if (!days) {
        throw new Error("Days is required");
    }
    // find the last payment by jobcardid
    const latestPayment = await ClientRepository.getClientLatestPayment(jobCardId);
    // if no latestpayment found create one with 1 day amount
    if (!latestPayment) {
        const jobCard = await jobCartRepository.getJobCardonlyDetailsByID(jobCardId);
        if (!jobCard) {
            throw new Error("JobCard not found");
        }
        const fullDate = getdate();
        const perdaySalary = calculatePerDaySalary(jobCard.monthlyCustomerCost, fullDate);
        const perDayAmount = jobCard.monthlyCustomerCost ? perdaySalary : (jobCard.perDayCustomerCost || 0);
        const newPayment = await createClientPayment({
            jobCardId: jobCardId,
            amount: perDayAmount * days,
            paymentMethod: "cash",
            proofUrl: "",
            userId: jobCard.userId || "",
        });
        return newPayment;
    }

    const oldDate = latestPayment.paidUntilDate ? new Date(latestPayment.paidUntilDate) : null;
    let baseDate;
    if (oldDate) {
        baseDate = new Date(oldDate);
    } else {
        const jobCard = await jobCartRepository.getJobCardonlyDetailsByID(jobCardId);
        if (jobCard && jobCard.serviceStart) {
            baseDate = new Date(jobCard.serviceStart);
        } else {
            baseDate = new Date();
        }
    }

    const newvalidUntillDate = new Date(baseDate);
    newvalidUntillDate.setDate(newvalidUntillDate.getDate() + Number(days));
    console.log("New valid until date:", newvalidUntillDate);
    const updatedPayment = await ClientRepository.extendPaymentDate(latestPayment._id, newvalidUntillDate, {
        day: Number(days),
        oldvalidUntillDate: oldDate,
        newvalidUntillDate: newvalidUntillDate,
        reason: reason || "",
    });
    return updatedPayment;
}

async function createClientPayment(data) {
    try {
        const { jobCardId, amount, paymentMethod, proofUrl, userId } = data;

        const jobCard = await JobCard.findById(jobCardId);

        if (!jobCard) {
            throw new Error("JobCard not found");
        }



        let resolvedUserId = userId;
        if (!resolvedUserId && jobCard.patientDetails?.phone) {
            try {
                const Client = require("../modals/clientModel");
                const cleanPhone = jobCard.patientDetails.phone.toString().replace(/\D/g, "").slice(-10);
                const client = await Client.findOne({
                    $or: [
                        { phone: jobCard.patientDetails.phone },
                        { phone: cleanPhone },
                        { phone: new RegExp(cleanPhone + '$') }
                    ]
                });
                if (client) resolvedUserId = client._id;
            } catch (err) {
                console.error("Error resolving Client userId:", err.message);
            }
        }

        // Get latest payment status
        const latestPayment =
            await ClientRepository.getLatestClientPaymentByJobCardId(jobCardId);

        // Previous balances
        const currentAvailable =
            latestPayment?.availableBalance || 0;

        const currentRemaining =
            latestPayment?.remainingAmount || 0;

        // Add new payment to wallet
        const totalAvailable =
            currentAvailable + Number(amount);

        // Clear previous debt first
        const paymentToDebt =
            currentRemaining > 0
                ? Math.min(totalAvailable, currentRemaining)
                : 0;

        // Remaining amount after debt clearance
        const amountAfterDebt =
            totalAvailable - paymentToDebt;

        // Per day cost - first check if monthlyCustomerCost exists and convert, otherwise fallback to perDayCustomerCost
        let perDayAmount = 0;
        if (jobCard.monthlyCustomerCost && jobCard.monthlyCustomerCost > 0) {
            const currentDateStr = getdate();
            perDayAmount = calculatePerDaySalary(jobCard.monthlyCustomerCost, currentDateStr);
        } else {
            perDayAmount = jobCard.perDayCustomerCost || 0;
        }

        // Calculate service days covered
        const daysCovered =
            perDayAmount > 0
                ? Math.floor(amountAfterDebt / perDayAmount)
                : 0;

        // Money used for covered days
        const amountUsedForDays =
            daysCovered * perDayAmount;

        // Remaining due amount
        const finalRemaining =
            currentRemaining > totalAvailable
                ? currentRemaining - totalAvailable
                : 0;

        // Remaining wallet balance
        const finalAvailable =
            amountAfterDebt - amountUsedForDays;

        // Service start date
        const serviceStartDate = new Date(
            jobCard.serviceStart ||
            jobCard.inquiryId?.startDate ||
            new Date()
        );

        // Previous paid until date
        const previousPaidUntil =
            latestPayment?.paidUntilDate
                ? new Date(latestPayment.paidUntilDate)
                : null;

        // Determine payment start date
        let paidFromDate;

        if (previousPaidUntil) {
            paidFromDate = new Date(previousPaidUntil);

            // Start from next day after previous payment end
            paidFromDate.setDate(
                paidFromDate.getDate() + 1
            );
        } else {
            paidFromDate = new Date(serviceStartDate);
        }

        // Calculate paid until date
        const paidUntilDate = new Date(paidFromDate);

        if (daysCovered > 0) {
            paidUntilDate.setDate(
                paidUntilDate.getDate() + (daysCovered - 1)
            );
        }

        // Payment status
        const paymentStatus =
            finalRemaining > 0 ? "pending" : "paid";

        // Create payment object
        const clientPaymentData = {
            jobCardId,
            userId: resolvedUserId || undefined,

            amount: Number(amount),

            remainingAmount: finalRemaining,

            remainingDays:
                perDayAmount > 0
                    ? Math.ceil(finalRemaining / perDayAmount)
                    : 0,

            availableBalance: finalAvailable,

            dayCovered: daysCovered,

            paymentStatus,

            paymentMethod: paymentMethod || "cash",

            paymentDate: new Date(),

            proofUrl: proofUrl || "",

            paidFromDate,

            paidUntilDate,

            transactionId: data.transactionId || null,
        };

        // Save payment
        const clientPayment =
            await ClientRepository.createClientPayment(
                clientPaymentData
            );

        // Generate invoice for client payment
        try {
            await createInvoiceService({
                jobcard: jobCardId,
                clientPayment: clientPayment._id
            });
        } catch (invErr) {
            console.error("Failed to generate invoice in createClientPayment:", invErr.message);
        }

        // Save in PaymentTransaction schema as well!
        try {
            const PaymentTransaction = require("../modals/PaymentTransaction");
            const orderId = `TXN-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

            const newTxn = await PaymentTransaction.create({
                orderId,
                userId: resolvedUserId || undefined,
                referenceType: "JobCard",
                referenceId: jobCardId,
                amount: Number(amount),
                status: "success",
                paymentMethod: paymentMethod || "cash",
                trackingId: data.transactionId || `MAN-${Date.now()}`,
                proofUrl: proofUrl || ""
            });

            try {
                await ClientRepository.updateClientPayment(clientPayment._id, {
                    paymentTransactionId: newTxn._id,
                    transactionId: data.transactionId || orderId
                });
            } catch (linkErr) {
                console.error("Failed to link transaction to ClientPayment:", linkErr.message);
            }

            try {
                const { syncJobCardTransactions } = require("./jobcartservice");
                await syncJobCardTransactions(jobCardId);
            } catch (syncErr) {
                console.error("Failed to sync transactions to jobcard in createClientPayment:", syncErr.message);
            }
        } catch (txnError) {
            console.error("Failed to log PaymentTransaction for JobCard payment:", txnError.message);
        }

        return clientPayment;

    } catch (error) {
        throw error;
    }
};

const getTodayDuePayments = async () => {
    try {
        const ongoingJobs = await JobCard.find({ status: "assigned" });
        const dueClients = [];

        for (const job of ongoingJobs) {
            const latestPayment = await ClientRepository.getLatestClientPaymentByJobCardId(job._id);
            const remaining = latestPayment ? latestPayment.remainingAmount : 0;

            if (remaining > 0) {
                dueClients.push({
                    jobCardId: job._id,
                    patientName: job.patientDetails.name,
                    patientPhone: job.patientDetails.phone,
                    dueAmount: remaining,
                    lastUpdated: latestPayment ? latestPayment.paymentDate : new Date()
                });
            }
        }
        return dueClients;
    } catch (error) {
        throw error;
    }
}

const updateClientPayment = async (data) => {
    try {
        const { id, amount } = data;
        const existing = await ClientRepository.getClientPaymentById(id);
        const updateData = {
            amount: existing.amount + amount,
            remainingAmount: existing.remainingAmount - amount,
            paymentStatus: "paid",
            paymentDate: new Date()
        };
        return await ClientRepository.updateClientPayment(id, updateData);
    } catch (error) {
        throw error;
    }
}

const deleteClientPayment = async (id) => {
    try {
        return await ClientRepository.deleteClientPayment(id);
    } catch (error) {
        throw error;
    }
}

const getClientwithreachlimit = async () => {
    try {
        return await ClientRepository.getClientwithreachlimit();
    } catch (error) {
        throw error;
    }
}

const getClientwithoverlimit = async () => {
    try {
        return await ClientRepository.getClientwithoverlimit();
    } catch (error) {
        throw error;
    }
}

const getAllClientPayments = async (query) => {
    return await ClientRepository.getAllClientPayments(query);
}

const getClientPaymentById = async (id) => {
    return await ClientRepository.getClientPaymentById(id);
}

const getClientPaymentsByJobCardId = async (jobCardId) => {
    return await ClientRepository.getClientPaymentsByJobCardId(jobCardId);
}

const getReceivedPaymentByDate = async ({ startDate, endDate }) => {
    try {
        if (!startDate || !endDate) throw new Error("Start date and end date are required");
        return await ClientRepository.getReceivedPaymentByDate({ startDate, endDate });
    } catch (error) {
        throw error;
    }
}

const pendingClientRemainingAmountbydate = async ({ startDate, endDate }) => {
    try {
        if (!startDate || !endDate) throw new Error("Start date and end date are required");
        return await ClientRepository.pendingClientRemainingAmountbydate({ startDate, endDate });
    } catch (error) {
        throw error;
    }
}

const recalculateJobCardPayments = async (jobCardId) => {
    try {
        const JobCard = require("../modals/jobcartModel");
        const Invoice = require("../modals/invoiceModel");
        const ClientPayment = require("../modals/clientPayment");

        const jobCard = await JobCard.findById(jobCardId);
        if (!jobCard) {
            throw new Error("JobCard not found");
        }

        const hasCustomerCost = (jobCard.monthlyCustomerCost && jobCard.monthlyCustomerCost > 0) || (jobCard.perDayCustomerCost && jobCard.perDayCustomerCost > 0);
        if (!hasCustomerCost) {
            console.log(`recalculateJobCardPayments: neither monthlyCustomerCost nor perDayCustomerCost is set, skipping recalculation.`);
            return;
        }

        // Self-healing: Sync any successful Enquiry and JobCard transactions to ClientPayment if missing
        try {
            const PaymentTransaction = require("../modals/PaymentTransaction");
            const Enquiry = require("../modals/enqueryModel");

            // Look up associated enquiry if present
            let inquiryDoc = null;
            if (jobCard.inquiryId) {
                inquiryDoc = await Enquiry.findById(jobCard.inquiryId);
            }

            const queryConditions = [
                { referenceType: "JobCard", referenceId: jobCardId }
            ];

            // ONLY include Enquiry transactions if enquiry payment has NOT been converted yet!
            if (inquiryDoc && inquiryDoc.paymentStatus !== "converted" && inquiryDoc.paymentStatus === "paid" && inquiryDoc.paidAmount > 0) {
                queryConditions.push({ referenceType: "Enquiry", referenceId: inquiryDoc._id });
            }

            const relatedTxns = await PaymentTransaction.find({
                $or: queryConditions,
                status: "success"
            });

            const existingPayments = await ClientPayment.find({ jobCardId });

            for (const txn of relatedTxns) {
                // If it's an Enquiry transaction, check if it was already converted or covered
                if (txn.referenceType === "Enquiry") {
                    const enquiryAlreadyCovered = existingPayments.some(p => p.amount === txn.amount);
                    if (enquiryAlreadyCovered || (inquiryDoc && inquiryDoc.paymentStatus === "converted")) {
                        if (inquiryDoc && inquiryDoc.paymentStatus !== "converted") {
                            await Enquiry.findByIdAndUpdate(inquiryDoc._id, { paymentStatus: "converted", status: "approved" });
                        }
                        continue;
                    }
                }

                // Check if this transaction is already recorded in ClientPayment
                const alreadyExists = existingPayments.some(p => {
                    if (p.paymentTransactionId && p.paymentTransactionId.toString() === txn._id.toString()) return true;
                    if (p.transactionId && (p.transactionId === txn.orderId || (txn.trackingId && p.transactionId === txn.trackingId))) return true;
                    if (p.amount === txn.amount) {
                        const pTime = p.createdAt ? p.createdAt.getTime() : 0;
                        const tTime = txn.createdAt ? txn.createdAt.getTime() : 0;
                        const payTime = p.paymentDate ? p.paymentDate.getTime() : 0;
                        if (Math.abs(pTime - tTime) <= 300000 || Math.abs(payTime - tTime) <= 300000) return true;
                    }
                    return false;
                });

                if (!alreadyExists) {
                    console.log(`Self-healing: Creating missing ClientPayment on JobCard for txn ${txn.orderId}`);

                    let normalizedMethod = "upi";
                    const methodLower = (txn.paymentMethod || "").toLowerCase();
                    if (methodLower.includes("cash")) {
                        normalizedMethod = "cash";
                    } else if (methodLower.includes("card") || methodLower.includes("cc") || methodLower.includes("dc") || methodLower.includes("netbanking")) {
                        normalizedMethod = "card";
                    } else {
                        normalizedMethod = "upi";
                    }

                    const newCp = await ClientPayment.create({
                        jobCardId,
                        userId: txn.userId || jobCard.userId || undefined,
                        amount: txn.amount,
                        paymentMethod: normalizedMethod,
                        paymentStatus: "paid",
                        paymentDate: txn.createdAt,
                        transactionId: txn.orderId,
                        paymentTransactionId: txn._id,
                        proofUrl: txn.proofUrl || "",
                        remainingAmount: 0,
                        remainingDays: 0,
                        availableBalance: 0,
                        dayCovered: 0
                    });

                    existingPayments.push(newCp);

                    if (txn.referenceType === "Enquiry" && inquiryDoc) {
                        await Enquiry.findByIdAndUpdate(inquiryDoc._id, { paymentStatus: "converted", status: "approved" });
                    }
                }
            }
        } catch (selfHealingErr) {
            console.error("Error running self-healing transaction sync:", selfHealingErr.message);
        }

        const payments = await ClientPayment.find({ jobCardId }).sort({ paymentDate: 1, createdAt: 1 });

        let currentAvailable = 0;
        let currentRemaining = 0;
        let previousPaidUntil = null;

        const serviceStartDate = new Date(
            jobCard.serviceStart ||
            jobCard.inquiryId?.startDate ||
            new Date()
        );

        for (const payment of payments) {
            let perDayAmount = 0;
            if (jobCard.monthlyCustomerCost && jobCard.monthlyCustomerCost > 0) {
                const payDate = payment.paymentDate || new Date();
                const formatter = new Intl.DateTimeFormat('en-US', {
                    timeZone: 'Asia/Kolkata',
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit'
                });
                const parts = formatter.formatToParts(payDate);
                const day = parts.find(p => p.type === 'day').value;
                const month = parts.find(p => p.type === 'month').value;
                const year = parts.find(p => p.type === 'year').value;
                const payDateStr = `${day}/${month}/${year}`;
                perDayAmount = calculatePerDaySalary(jobCard.monthlyCustomerCost, payDateStr);
            } else {
                perDayAmount = jobCard.perDayCustomerCost || 0;
            }

            const totalAvailable = currentAvailable + Number(payment.amount);
            const paymentToDebt = currentRemaining > 0 ? Math.min(totalAvailable, currentRemaining) : 0;
            const amountAfterDebt = totalAvailable - paymentToDebt;

            const daysCovered = perDayAmount > 0 ? Math.floor(amountAfterDebt / perDayAmount) : 0;
            const amountUsedForDays = daysCovered * perDayAmount;

            const finalRemaining = currentRemaining > totalAvailable ? currentRemaining - totalAvailable : 0;
            const finalAvailable = amountAfterDebt - amountUsedForDays;

            let paidFromDate;
            if (previousPaidUntil) {
                paidFromDate = new Date(previousPaidUntil);
                paidFromDate.setDate(paidFromDate.getDate() + 1);
            } else {
                paidFromDate = new Date(serviceStartDate);
            }

            let paidUntilDate = new Date(paidFromDate);
            if (daysCovered > 0) {
                paidUntilDate.setDate(paidUntilDate.getDate() + (daysCovered - 1));
            }

            const paymentStatus = finalRemaining > 0 ? "pending" : "paid";

            payment.remainingAmount = finalRemaining;
            payment.remainingDays = perDayAmount > 0 ? Math.ceil(finalRemaining / perDayAmount) : 0;
            payment.availableBalance = finalAvailable;
            payment.dayCovered = daysCovered;
            payment.paymentStatus = paymentStatus;
            payment.paidFromDate = paidFromDate;
            if (daysCovered > 0) {
                payment.paidUntilDate = paidUntilDate;
            } else {
                payment.paidUntilDate = undefined;
            }
            await payment.save();

            const existingInvoice = await Invoice.findOne({ jobcard: jobCardId, clientPayment: payment._id });
            if (!existingInvoice || !existingInvoice.invoicepdf) {
                try {
                    if (existingInvoice && !existingInvoice.invoicepdf) {
                        console.log(`Self-healing: Deleting blank invoice ${existingInvoice._id} to trigger regeneration.`);
                        await Invoice.deleteOne({ _id: existingInvoice._id });
                    }
                    await createInvoiceService({
                        jobcard: jobCardId,
                        clientPayment: payment._id
                    });
                    console.log(`Invoice auto-generated for payment ${payment._id} after perDayCustomerCost set.`);
                } catch (invErr) {
                    console.error(`Failed to auto-generate invoice during recalculate: ${invErr.message}`);
                }
            }

            currentAvailable = finalAvailable;
            currentRemaining = finalRemaining;
            if (daysCovered > 0) {
                previousPaidUntil = paidUntilDate;
            }
        }
    } catch (error) {
        console.error("Error in recalculateJobCardPayments:", error.message);
        throw error;
    }
};



module.exports = {
    createClientPayment,
    updateClientPayment,
    deleteClientPayment,
    getAllClientPayments,
    getClientPaymentById,
    getClientPaymentsByJobCardId,
    getClientwithreachlimit,
    getClientwithoverlimit,
    getTodayDuePayments,
    getReceivedPaymentByDate,
    pendingClientRemainingAmountbydate,
    recalculateJobCardPayments,
    extendDate
}
