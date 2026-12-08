const InvoiceRepository = require("../repository/invoiceRepository");
const JobCard = require("../modals/jobcartModel");
const ClientPayment = require("../modals/clientPayment");
const { generatePdf } = require("../utils/pdfGenerator");
const { generateServiceInvoiceTemplate } = require("../utils/serviceInvocetemplate");
const { generateRentalInvoiceTemplate } = require("../utils/rentalInvoiceTemplate");
const { uploadPdfToS3 } = require("../utils/s3Upload");
const { sendInvoiceOnWhatsapp } = require("../utils/sendInvoiceonwhatsapp");
const { resolveOrderGstContext } = require("../utils/gstStateHelper");

/**
 * Universal Invoice Creation Service
 * Handles both JobCard Healthcare Services and Equipment Rentals based on invoiceType
 */
const createInvoiceService = async (data = {}) => {
    const invoiceType = data.invoiceType || (data.rentalOrder || data.rentalOrderId ? "rental" : "jobcard");

    if (invoiceType === "rental") {
        return await createRentalInvoiceService(data);
    }

    // --- JobCard Service Invoice Flow ---
    const { jobcard, clientPayment } = data;
    if (!jobcard) throw new Error("jobcard is required");
    if (!clientPayment) throw new Error("clientPayment is required");

    const jobCardExists = await JobCard.findById(jobcard)
        .populate("serviceDetails.service")
        .populate("inquiryId");
    if (!jobCardExists) throw new Error("JobCard not found");

    const paymentExists = await ClientPayment.findById(clientPayment);
    if (!paymentExists) throw new Error("ClientPayment not found");

    const existingInvoice = await InvoiceRepository.getInvoiceByJobCardAndPayment(jobcard, clientPayment);
    if (existingInvoice) {
        if (existingInvoice.invoicepdf) {
            return existingInvoice;
        }
        await InvoiceRepository.deleteInvoice(existingInvoice._id);
    }

    let invoiceRecord;
    try {
        invoiceRecord = await InvoiceRepository.createInvoice({
            invoiceType: "jobcard",
            jobcard,
            clientPayment,
            amountPaid: Number(paymentExists.amount || 0),
            remainingBalance: Number(paymentExists.remainingAmount || 0),
            invoicepdf: ""
        });
    } catch (createErr) {
        if (createErr.code === 11000) {
            const concurrentInvoice = await InvoiceRepository.getInvoiceByJobCardAndPayment(jobcard, clientPayment);
            if (concurrentInvoice && concurrentInvoice.invoicepdf) {
                return concurrentInvoice;
            }
            if (concurrentInvoice) {
                invoiceRecord = concurrentInvoice;
            } else {
                throw createErr;
            }
        } else {
            throw createErr;
        }
    }

    const paymentdetails = {
        _id: paymentExists._id,
        jobCardId: jobcard,
        amount: paymentExists.amount,
        paymentDate: paymentExists.paymentDate,
        createdAt: paymentExists.createdAt,
        paymentMethod: paymentExists.paymentMethod,
        paymentStatus: paymentExists.paymentStatus,
        remainingAmount: paymentExists.remainingAmount,
        paidUntilNow: paymentExists.paidUntilDate || "N/A",
        paidFromDate: paymentExists?.paidFromDate || "N/A",
        proofUrl: paymentExists.proofUrl,
        clientName: jobCardExists.patientDetails?.name || jobCardExists.inquiryId?.patientName || jobCardExists.inquiryId?.name || "N/A",
        clientPhone: jobCardExists.patientDetails?.phone || jobCardExists.inquiryId?.patientPhone || jobCardExists.inquiryId?.phone || "",
        clientAddress:
            jobCardExists.patientDetails?.address ||
            jobCardExists.inquiryId?.patientAddress ||
            jobCardExists.inquiryId?.address ||
            "",
        serviceName:
            jobCardExists.serviceDetails?.service?.name || jobCardExists.inquiryId?.serviceName || "Healthcare Service",
        plan: jobCardExists.serviceDetails?.plan || "",
        timing: jobCardExists.serviceDetails?.timing || "",
        invoiceNumber: invoiceRecord.invoiceNumber,
        clientPincode: jobCardExists.patientDetails?.pincode || jobCardExists.inquiryId?.pincode || "",
        serviceStartDate: jobCardExists.serviceStart || jobCardExists.inquiryId?.startDate || "",
    };

    const html = generateServiceInvoiceTemplate(paymentdetails);
    const pdfBuffer = await generatePdf(html);
    const invoiceFileName = `Invoice_${paymentdetails.invoiceNumber || invoiceRecord._id}.pdf`;
    const invoicepdfurl = await uploadPdfToS3(pdfBuffer, invoiceFileName, "jobcards");
    console.log("Invoice PDF uploaded to S3 at URL:", invoicepdfurl);

    await InvoiceRepository.updateInvoice(invoiceRecord._id, { invoicepdf: invoicepdfurl });

    if (paymentdetails.clientPhone) {
        try {
            await sendInvoiceOnWhatsapp(
                paymentdetails.clientPhone,
                invoicepdfurl,
                invoiceFileName,
                paymentdetails.clientName,
                paymentdetails.serviceName || "Healthcare Service"
            );
            console.log("Invoice sent via WhatsApp to:", paymentdetails.clientPhone);
        } catch (whatsappError) {
            console.error("Failed to send invoice via WhatsApp:", whatsappError);
        }
    }

    return await InvoiceRepository.getInvoiceById(invoiceRecord._id);
};

/**
 * Dedicated Rental Invoice Creator
 */
const createRentalInvoiceService = async (data = {}) => {
    const rentalOrderId = data.rentalOrder || data.rentalOrderId;
    const paymentTransactionId = data.paymentTransaction || data.transactionId || data.paymentTransactionId;
    const rentalInvoiceType = data.rentalInvoiceType || "advance"; // "advance", "balance", "renewal"

    if (!rentalOrderId) {
        throw new Error("rentalOrder (or rentalOrderId) is required for rental invoices");
    }

    const RentalOrder = require("../modals/rentalOrder");
    const PaymentTransaction = require("../modals/PaymentTransaction");

    const order = await RentalOrder.findById(rentalOrderId)
        .populate("items.equipmentId", "name gstpercentage hsnnumber rentPricePerMonth finalRentalPricePerMonth")
        .lean();
    if (!order) {
        throw new Error(`Rental order not found with ID: ${rentalOrderId}`);
    }

    let transaction = null;
    if (paymentTransactionId) {
        transaction = await PaymentTransaction.findById(paymentTransactionId).lean();
    } else if (order.paymentTransaction && order.paymentTransaction.length > 0) {
        const latestPayment = order.paymentTransaction[order.paymentTransaction.length - 1];
        if (latestPayment.paymentId) {
            transaction = await PaymentTransaction.findById(latestPayment.paymentId).lean();
        }
    }

    // Check existing invoice for this rental order and payment transaction
    if (paymentTransactionId) {
        const existingInvoice = await InvoiceRepository.getInvoiceByRentalOrderAndPayment(rentalOrderId, paymentTransactionId);
        if (existingInvoice && existingInvoice.invoicepdf) {
            return existingInvoice;
        }
        if (existingInvoice) {
            await InvoiceRepository.deleteInvoice(existingInvoice._id);
        }
    }

    const amountPaid = data.amountPaid !== undefined
        ? Number(data.amountPaid)
        : (transaction ? Number(transaction.amount) : Number(order.paidAmount || 0));

    const remainingBalance = data.remainingBalance !== undefined
        ? Number(data.remainingBalance)
        : Number(order.remainingAmount || 0);

    // Create Invoice Record in DB
    const invoiceRecord = await InvoiceRepository.createInvoice({
        invoiceType: "rental",
        rentalOrder: order._id,
        paymentTransaction: transaction?._id || null,
        rentalInvoiceType,
        amountPaid,
        remainingBalance,
        invoicepdf: ""
    });

    const fallbackGstContext = resolveOrderGstContext({
        deliveryPincode: order.deliveryAddress?.pincode,
        deliveryState: order.deliveryAddress?.state,
        deliveryCity: order.deliveryAddress?.city,
        companyGstin: order.companyGstin,
    });
    const hasSavedTaxMode = typeof order.isSameState === "boolean" && Boolean(order.gstType);
    const resolvedIsSameState = hasSavedTaxMode ? order.isSameState : fallbackGstContext.isSameState;
    const resolvedGstType = hasSavedTaxMode ? order.gstType : fallbackGstContext.gstType;

    const matchedRenewalEntry = rentalInvoiceType === "renewal" && Array.isArray(order.renewalHistory) && order.renewalHistory.length > 0
        ? (order.renewalHistory.find(h => transaction?._id && h?.transactionId?.toString() === transaction._id.toString())
            || order.renewalHistory[order.renewalHistory.length - 1])
        : null;

    const effectiveStartDate = rentalInvoiceType === "renewal"
        ? (data.renewalStartDate || matchedRenewalEntry?.startDate || order.rentstartDate)
        : order.rentstartDate;
    const effectiveEndDate = rentalInvoiceType === "renewal"
        ? (data.renewalEndDate || matchedRenewalEntry?.endDate || order.rentEndDate)
        : order.rentEndDate;
    const effectiveDuration = rentalInvoiceType === "renewal"
        ? (data.renewalDuration || matchedRenewalEntry?.duration || order.duration)
        : order.duration;
    const effectiveItems = rentalInvoiceType === "renewal"
        ? ((Array.isArray(data.renewalItems) && data.renewalItems.length > 0)
            ? data.renewalItems
            : ((matchedRenewalEntry?.items && matchedRenewalEntry.items.length > 0) ? matchedRenewalEntry.items : order.items))
        : order.items;
    const effectiveOverdueCleared = rentalInvoiceType === "renewal"
        ? Number(data.overdueAmountCleared ?? matchedRenewalEntry?.overdueAmountCleared ?? 0)
        : 0;

    // Prepare template data
    const invoiceTemplateData = {
        invoiceNumber: invoiceRecord.invoiceNumber,
        invoiceDate: invoiceRecord.createdAt || new Date(),
        rentalOrderNumber: order.rentalOrderNumber,
        rentalInvoiceType,
        rentstartDate: effectiveStartDate,
        rentEndDate: effectiveEndDate,
        duration: effectiveDuration,
        clientdetails: order.clientdetails,
        deliveryAddress: order.deliveryAddress,
        items: effectiveItems,
        grandTotal: order.grandTotal,
        securityDepositAmount: order.securityDepositAmount,
        overdueAmountCleared: effectiveOverdueCleared,
        isSameState: resolvedIsSameState,
        gstType: resolvedGstType,
        companyGstin: order.companyGstin || fallbackGstContext.companyGstin,
        companyStateCode: order.companyStateCode || fallbackGstContext.companyStateCode,
        placeOfSupplyState: order.placeOfSupplyState || fallbackGstContext.placeOfSupplyState,
        placeOfSupplyStateCode: order.placeOfSupplyStateCode || fallbackGstContext.placeOfSupplyStateCode,
        amountPaid,
        remainingBalance,
        paymentMethod: transaction?.paymentMethod || (order.paymentTransaction?.[0]?.paymentMethod) || "cash",
        transactionId: transaction?.orderId || transaction?.bankRefNo || ""
    };

    // Render HTML & generate PDF
    const html = generateRentalInvoiceTemplate(invoiceTemplateData);
    const pdfBuffer = await generatePdf(html);

    // Upload to S3 in the "invoices" folder
    const invoiceFileName = `Invoice_${invoiceRecord.invoiceNumber || invoiceRecord._id}.pdf`;
    const invoicepdfurl = await uploadPdfToS3(pdfBuffer, invoiceFileName, "invoices");
    console.log("[Rental Invoice] PDF uploaded to S3 at URL:", invoicepdfurl);

    // Update invoice record with S3 PDF URL
    await InvoiceRepository.updateInvoice(invoiceRecord._id, { invoicepdf: invoicepdfurl });

    // Send PDF to Client via WhatsApp (Invoices are only sent to client, not admin)
    const clientPhone = order.clientdetails?.phone;
    const clientName = order.clientdetails?.name || "Customer";

    if (clientPhone) {
        try {
            await sendInvoiceOnWhatsapp(
                clientPhone,
                invoicepdfurl,
                invoiceFileName,
                clientName,
                `Rental Order #${order.rentalOrderNumber}`
            );
            console.log(`[Rental Invoice] Sent to Client WhatsApp (${clientPhone}) successfully`);
        } catch (clientErr) {
            console.error("[Rental Invoice] Failed to send to Client WhatsApp:", clientErr.message);
        }
    }

    return await InvoiceRepository.getInvoiceById(invoiceRecord._id);
};

const getAllInvoicesService = async (query) => {
    return await InvoiceRepository.getInvoices(query);
};

const getInvoiceByIdService = async (id) => {
    const invoice = await InvoiceRepository.getInvoiceById(id);
    if (!invoice) throw new Error("Invoice not found");
    return invoice;
};

const getInvoiceByInvoiceNumberService = async (invoiceNumber) => {
    const invoice = await InvoiceRepository.getInvoiceByInvoiceNumber(invoiceNumber);
    if (!invoice) throw new Error("Invoice not found");
    return invoice;
};

const getInvoicesByJobCardIdService = async (jobCardId) => {
    return await InvoiceRepository.getInvoicesByJobCardId(jobCardId);
};

const getInvoicesByClientPaymentIdService = async (clientPaymentId) => {
    return await InvoiceRepository.getInvoicesByClientPaymentId(clientPaymentId);
};

const getInvoicesByRentalOrderIdService = async (rentalOrderId) => {
    return await InvoiceRepository.getInvoicesByRentalOrderId(rentalOrderId);
};

const updateInvoiceService = async (id, data) => {
    const invoice = await InvoiceRepository.updateInvoice(id, data);
    if (!invoice) throw new Error("Invoice not found or could not be updated");
    return invoice;
};

const deleteInvoiceService = async (id) => {
    const invoice = await InvoiceRepository.deleteInvoice(id);
    if (!invoice) throw new Error("Invoice not found or could not be deleted");
    return invoice;
};

const getInvoiceByDateRangeService = async (startDate, endDate) => {
    if (!startDate || !endDate) throw new Error("Start date and end date are required");
    return await InvoiceRepository.getInvoiceByDateRange(startDate, endDate);
};

const getInvoiceByClientNameOrNumberService = async (query) => {
    const { clientName, number } = query;
    if (!clientName && !number) throw new Error("Client name or phone number is required");
    return await InvoiceRepository.getInvoiceByClientNameOrNumber({ clientName: clientName || "", number: number || "" });
};

module.exports = {
    createInvoiceService,
    createRentalInvoiceService,
    getAllInvoicesService,
    getInvoiceByIdService,
    getInvoiceByInvoiceNumberService,
    getInvoicesByJobCardIdService,
    getInvoicesByClientPaymentIdService,
    getInvoicesByRentalOrderIdService,
    updateInvoiceService,
    deleteInvoiceService,
    getInvoiceByDateRangeService,
    getInvoiceByClientNameOrNumberService
};
