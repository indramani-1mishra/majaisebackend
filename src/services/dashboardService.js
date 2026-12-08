const ClientRepository = require("../repository/ClientRepository");
const JobCard = require("../modals/jobcartModel");
const ClientPayment = require("../modals/clientPayment");
const WorkerPayout = require("../modals/Workerpayeout");
const Enquiry = require("../modals/enqueryModel");
const PaymentTransaction = require("../modals/PaymentTransaction");
const RentalOrder = require("../modals/rentalOrder");

const parseCustomBound = (value, isEnd = false) => {
    if (!value) return null;
    const str = String(value).trim();
    const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    const parsed = ymdMatch
        ? new Date(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]))
        : new Date(str);
    if (Number.isNaN(parsed.getTime())) return null;
    if (isEnd) {
        parsed.setHours(23, 59, 59, 999);
    } else {
        parsed.setHours(0, 0, 0, 0);
    }
    return parsed;
};

/**
 * Resolve normalized start/end Date bounds for dashboard filters.
 */
const resolveDateRange = (filter = 'all', customRange = {}) => {
    const now = new Date();
    let startDate = new Date(0);
    let endDate = null;

    if (filter === 'custom' && (customRange?.startDate || customRange?.endDate)) {
        const parsedStart = parseCustomBound(customRange.startDate, false);
        const parsedEnd = parseCustomBound(customRange.endDate, true);
        if (parsedStart) startDate = parsedStart;
        if (parsedEnd) endDate = parsedEnd;
        if (parsedStart && parsedEnd && startDate > endDate) {
            const swappedStart = new Date(parsedEnd);
            swappedStart.setHours(0, 0, 0, 0);
            const swappedEnd = new Date(parsedStart);
            swappedEnd.setHours(23, 59, 59, 999);
            startDate = swappedStart;
            endDate = swappedEnd;
        }
        return { startDate, endDate };
    }

    if (filter === 'today') {
        startDate = new Date(now);
        startDate.setHours(0, 0, 0, 0);
    } else if (filter === 'week') {
        startDate = new Date(now);
        startDate.setDate(startDate.getDate() - 7);
    } else if (filter === 'month') {
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    }

    return { startDate, endDate };
};

/**
 * Generate the Admin Dashboard Payment Summary with Filters
 * @param {string} filter - 'today', 'week', 'month', 'all', 'custom'
 * @param {object} customRange - Optional { startDate, endDate } for custom filter
 */
const getAdminDashboardSummary = async (filter = 'all', customRange = {}) => {
    try {
        const { startDate, endDate } = resolveDateRange(filter, customRange);
        const dateFilter = {
            $gte: startDate,
            ...(endDate ? { $lte: endDate } : {})
        };

        // 1. Total Received (Actual payments from JobCard clients)
        const revenueResult = await ClientPayment.aggregate([
            { $match: { paymentDate: dateFilter, amount: { $gt: 0 } } },
            { $group: { _id: null, total: { $sum: "$amount" } } }
        ]);
        const totalReceived = revenueResult.length > 0 ? revenueResult[0].total : 0;

        // 1b. Active JobCard Received (payments belonging to assigned / ongoing JobCards)
        const activeJobCardRevenueResult = await ClientPayment.aggregate([
            { $match: { paymentDate: dateFilter, amount: { $gt: 0 } } },
            {
                $lookup: {
                    from: "jobcards",
                    localField: "jobCardId",
                    foreignField: "_id",
                    as: "jobInfo"
                }
            },
            { $unwind: "$jobInfo" },
            { $match: { "jobInfo.status": { $in: ["assigned", "ongoing"] } } },
            { $group: { _id: null, total: { $sum: "$amount" } } }
        ]);
        const activeJobCardReceived = activeJobCardRevenueResult.length > 0 ? activeJobCardRevenueResult[0].total : 0;

        // 1c. Total Received from Rent (date range + rental reference only, no status filter)
        const rentalRevenueResult = await PaymentTransaction.aggregate([
            {
                $match: {
                    referenceType: { $in: ["RentalOrder", "RentalOrdar"] },
                    createdAt: dateFilter,
                    amount: { $gt: 0 }
                }
            },
            { $group: { _id: null, total: { $sum: "$amount" } } }
        ]);
        const totalRentalReceived = rentalRevenueResult.length > 0 ? rentalRevenueResult[0].total : 0;

        // Combined money received from Active JobCards + Rental orders
        const totalCombinedMoneyReceived = activeJobCardReceived + totalRentalReceived;

        // 2. Total Due (Billed to clients via attendance - kept in payload for backward compatibility)
        const billedResult = await ClientPayment.aggregate([
            { $match: { paymentDate: dateFilter, amount: 0 } },
            {
                $lookup: {
                    from: "jobcards",
                    localField: "jobCardId",
                    foreignField: "_id",
                    as: "jobInfo"
                }
            },
            { $unwind: "$jobInfo" },
            { $group: { _id: null, total: { $sum: "$jobInfo.perDayCustomerCost" } } }
        ]);
        const totalBilled = billedResult.length > 0 ? billedResult[0].total : 0;

        // 3. Total Payment given to Worker
        const workerPayoutResult = await WorkerPayout.aggregate([
            { $match: { payoutDate: dateFilter, status: "paid" } },
            { $group: { _id: null, total: { $sum: "$amount" } } }
        ]);
        const totalPaidToWorkers = workerPayoutResult.length > 0 ? workerPayoutResult[0].total : 0;

        // 4. Current Outstanding & Active JobCards (Global live snapshot)
        const ongoingJobs = await JobCard.find({ status: "assigned" });
        let currentOutstanding = 0;
        for (const job of ongoingJobs) {
            const latest = await ClientRepository.getLatestClientPaymentByJobCardId(job._id);
            currentOutstanding += (latest ? latest.remainingAmount : 0);
        }

        // 4b. Ongoing Rental Equipment Count (sum of quantities across all items in orderStatus: "ongoing")
        const ongoingRentalAgg = await RentalOrder.aggregate([
            { $match: { orderStatus: "ongoing" } },
            {
                $project: {
                    itemQty: {
                        $sum: {
                            $map: {
                                input: { $ifNull: ["$items", []] },
                                as: "it",
                                in: { $ifNull: ["$$it.quantity", 1] }
                            }
                        }
                    }
                }
            },
            {
                $group: {
                    _id: null,
                    totalEquipmentCount: { $sum: "$itemQty" },
                    totalOrderCount: { $sum: 1 }
                }
            }
        ]);
        const ongoingRentalEquipment = ongoingRentalAgg.length > 0 ? ongoingRentalAgg[0].totalEquipmentCount : 0;
        const ongoingRentalOrders = ongoingRentalAgg.length > 0 ? ongoingRentalAgg[0].totalOrderCount : 0;

        // 5. Enquiry Stats
        const totalEnquiries = await Enquiry.countDocuments({
            createdAt: dateFilter
        });

        return {
            summary: {
                totalReceived,
                activeJobCardReceived,
                totalRentalReceived,
                totalCombinedMoneyReceived,
                totalBilled,
                totalPaidToWorkers,
                netBalance: totalReceived - totalPaidToWorkers,
                currentOutstanding
            },
            stats: {
                activeJobs: ongoingJobs.length,
                ongoingRentalEquipment,
                ongoingRentalOrders,
                newEnquiries: totalEnquiries,
                filterApplied: filter
            }
        };
    } catch (error) {
        throw error;
    }
};

module.exports = {
    resolveDateRange,
    getAdminDashboardSummary
};
