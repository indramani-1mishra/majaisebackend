const Invoice = require("../modals/invoiceModel");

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
        .populate("rentalOrder")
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
        .populate("rentalOrder")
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
        .populate("rentalOrder")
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
        .populate("rentalOrder")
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
        .populate("rentalOrder")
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
    const JobCard = require("../modals/jobcartModel");
    
    const matchingJobCards = await JobCard.find({
        $or: [
            { "patientDetails.name": { $regex: clientName || number || "", $options: "i" } },
            { "patientDetails.phone": { $regex: clientName || number || "", $options: "i" } },
            { "inquiryId.name": { $regex: clientName || number || "", $options: "i" } },
            { "inquiryId.phone": { $regex: clientName || number || "", $options: "i" } },
            { "inquiryId.patientName": { $regex: clientName || number || "", $options: "i" } },
            { "inquiryId.patientPhone": { $regex: clientName || number || "", $options: "i" } }
        ]
    }).select("_id");
    
    const jobCardIds = matchingJobCards.map(jc => jc._id);
    
    return await Invoice.find({ jobcard: { $in: jobCardIds } })
        .populate({
            path: "jobcard",
            populate: { path: "serviceDetails.service" }
        })
        .populate("clientPayment")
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
