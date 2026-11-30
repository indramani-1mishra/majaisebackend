const Invoice = require("../modals/invoiceModel");

const RENTAL_ORDER_POPULATE = {
    path: "rentalOrder",
    populate: {
        path: "items.equipmentId",
        select: "name pic gstpercentage hsnnumber rentPricePerMonth finalRentalPricePerMonth"
    }
};

const createInvoice = async (data) => {
    return await Invoice.create(data);
};

const getInvoiceById = async (id) => {
    return await Invoice.findById(id)
        .populate({
            path: "jobcard",
            populate: { path: "serviceDetails.service" }
        })
        .populate("clientPayment")
        .populate(RENTAL_ORDER_POPULATE)
        .populate("paymentTransaction")
        .sort({ createdAt: -1 });
};

const getInvoiceByInvoiceNumber = async (invoiceNumber) => {
    return await Invoice.findOne({ invoiceNumber })
        .populate({
            path: "jobcard",
            populate: { path: "serviceDetails.service" }
        })
        .populate("clientPayment")
        .populate(RENTAL_ORDER_POPULATE)
        .populate("paymentTransaction")
        .sort({ createdAt: -1 });
};

const getInvoices = async (query = {}) => {
    const { page = 1, limit = 500, jobCardId, clientPaymentId, invoiceNumber, invoiceType, rentalOrderId } = query;
    const filter = {};

    if (jobCardId) filter.jobcard = jobCardId;
    if (clientPaymentId) filter.clientPayment = clientPaymentId;
    if (invoiceNumber) filter.invoiceNumber = invoiceNumber;
    if (invoiceType) filter.invoiceType = invoiceType;
    if (rentalOrderId) filter.rentalOrder = rentalOrderId;

    return await Invoice.find(filter)
        .populate({
            path: "jobcard",
            populate: { path: "serviceDetails.service" }
        })
        .populate("clientPayment")
        .populate(RENTAL_ORDER_POPULATE)
        .populate("paymentTransaction")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(Number(limit));
};

const getInvoicesByJobCardId = async (jobCardId) => {
    return await Invoice.find({ jobcard: jobCardId })
        .populate({
            path: "jobcard",
            populate: { path: "serviceDetails.service" }
        })
        .populate("clientPayment")
        .sort({ createdAt: -1 });
};

const getInvoicesByClientPaymentId = async (clientPaymentId) => {
    return await Invoice.find({ clientPayment: clientPaymentId })
        .populate({
            path: "jobcard",
            populate: { path: "serviceDetails.service" }
        })
        .populate("clientPayment")
        .sort({ createdAt: -1 });
};

const getInvoiceByJobCardAndPayment = async (jobCardId, clientPaymentId) => {
    return await Invoice.findOne({ jobcard: jobCardId, clientPayment: clientPaymentId });
};

const getInvoiceByRentalOrderAndPayment = async (rentalOrderId, paymentTransactionId) => {
    return await Invoice.findOne({ rentalOrder: rentalOrderId, paymentTransaction: paymentTransactionId });
};

const getInvoicesByRentalOrderId = async (rentalOrderId) => {
    return await Invoice.find({ rentalOrder: rentalOrderId })
        .populate(RENTAL_ORDER_POPULATE)
        .populate("paymentTransaction")
        .sort({ createdAt: -1 });
};

const updateInvoice = async (id, data) => {
    return await Invoice.findByIdAndUpdate(id, data, {
        returnDocument: "after",
        runValidators: true
    })
        .populate({
            path: "jobcard",
            populate: { path: "serviceDetails.service" }
        })
        .populate("clientPayment")
        .populate(RENTAL_ORDER_POPULATE)
        .populate("paymentTransaction");
};

const deleteInvoice = async (id) => {
    return await Invoice.findByIdAndDelete(id);
};

const getInvoiceByDateRange = async (startDate, endDate) => {
    const start = new Date(startDate);
    start.setUTCHours(0, 0, 0, 0);

    const end = new Date(endDate);
    end.setUTCHours(23, 59, 59, 999);

    return await Invoice.find({
        invoiceDate: {
            $gte: start,
            $lte: end
        }
    })
        .populate({
            path: "jobcard",
            populate: { path: "serviceDetails.service" }
        })
        .populate("clientPayment")
        .populate("rentalOrder")
        .populate("paymentTransaction")
        .sort({ createdAt: -1 });
};

const getInvoiceByClientNameOrNumber = async (query) => {
    const { clientName, number } = query;
    const term = (clientName || number || "").trim();

    if (!term) {
        return await Invoice.find({})
            .populate({
                path: "jobcard",
                populate: { path: "serviceDetails.service" }
            })
            .populate("clientPayment")
            .populate("rentalOrder")
            .populate("paymentTransaction")
            .sort({ invoiceDate: -1 });
    }

    const JobCard = require("../modals/jobcartModel");
    const RentalOrder = require("../modals/rentalOrder");
    const PaymentTransaction = require("../modals/PaymentTransaction");

    const regex = { $regex: term, $options: "i" };

    const [matchingJobCards, matchingRentalOrders, matchingTransactions] = await Promise.all([
        JobCard.find({
            $or: [
                { "patientDetails.name": regex },
                { "patientDetails.phone": regex },
                { "inquiryId.name": regex },
                { "inquiryId.phone": regex },
                { "inquiryId.patientName": regex },
                { "inquiryId.patientPhone": regex }
            ]
        }).select("_id"),
        RentalOrder.find({
            $or: [
                { "clientdetails.name": regex },
                { "clientdetails.phone": regex },
                { "rentalOrderNumber": regex }
            ]
        }).select("_id"),
        PaymentTransaction.find({
            $or: [
                { "orderId": regex },
                { "customerName": regex },
                { "customerPhone": regex }
            ]
        }).select("_id")
    ]);

    const jobCardIds = matchingJobCards.map(jc => jc._id);
    const rentalOrderIds = matchingRentalOrders.map(ro => ro._id);
    const transactionIds = matchingTransactions.map(tx => tx._id);

    const orConditions = [];
    if (jobCardIds.length > 0) orConditions.push({ jobcard: { $in: jobCardIds } });
    if (rentalOrderIds.length > 0) orConditions.push({ rentalOrder: { $in: rentalOrderIds } });
    if (transactionIds.length > 0) orConditions.push({ paymentTransaction: { $in: transactionIds } });

    if (!isNaN(Number(term))) {
        orConditions.push({ invoiceNumber: Number(term) });
    }

    if (orConditions.length === 0) {
        return [];
    }

    return await Invoice.find({ $or: orConditions })
        .populate({
            path: "jobcard",
            populate: { path: "serviceDetails.service" }
        })
        .populate("clientPayment")
        .populate("rentalOrder")
        .populate("paymentTransaction")
        .sort({ invoiceDate: -1 });
};

module.exports = {
    createInvoice,
    getInvoiceById,
    getInvoiceByInvoiceNumber,
    getInvoices,
    getInvoicesByJobCardId,
    getInvoicesByClientPaymentId,
    getInvoiceByJobCardAndPayment,
    getInvoiceByRentalOrderAndPayment,
    getInvoicesByRentalOrderId,
    updateInvoice,
    deleteInvoice,
    getInvoiceByDateRange,
    getInvoiceByClientNameOrNumber
};
