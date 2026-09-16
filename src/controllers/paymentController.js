const PaymentTransaction = require("../modals/PaymentTransaction");
const ProductOrder = require("../modals/ProductOrder");
const ClientPayment = require("../modals/clientPayment");
const Enquiry = require("../modals/enqueryModel");
const Client = require("../modals/clientModel");
const Order = require("../modals/Order");
const serverConfig = require("../config/serverConfig");
const paymentCrypto = require("../utils/paymentCrypto");
const clientPaymentService = require("../services/clientPayementService");

const normalizePaymentMethod = (method) => {
    const methodLower = (method || "").toLowerCase();
    if (methodLower.includes("cash")) {
        return "cash";
    }
    if (methodLower.includes("card") || methodLower.includes("cc") || methodLower.includes("dc") || methodLower.includes("netbanking") || methodLower.includes("credit") || methodLower.includes("debit")) {
        return "card";
    }
    return "upi";
};

// Initiate payment transaction (Default: ICICI Bank Orange PG, Fallback: Kotak CCAvenue)
const initiatePayment = async (req, res) => {
    try {
        const {
            amount,
            referenceType,
            referenceId,
            userId,
            billingName,
            name,
            billingTel,
            phone,
            billingEmail,
            email,
            billingAddress,
            billingCity,
            billingState,
            billingZip,
            gateway,
            clientRedirectUrl,
            returnURL: customReturnURL
        } = req.body;

        if (!amount || !referenceType || !referenceId) {
            return res.status(400).json({
                success: false,
                message: "Missing required fields: amount, referenceType, referenceId, and userId are mandatory."
            });
        }

        // Automatic gateway detection: Default to ICICI unless explicitly requested as KOTAK
        const selectedGateway = (gateway && typeof gateway === "string" && gateway.trim().toUpperCase() === "KOTAK")
            ? "KOTAK"
            : "ICICI";

        const customerName = (billingName || name || "Customer").trim();
        const customerMobile = (billingTel || phone || "9999999999").trim();
        const customerEmail = (billingEmail || email || "support@safehandlifecare.com").trim();
        const orderId = `ORD-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

        if (selectedGateway === "ICICI") {
            if (!serverConfig.ICICI_SECURE_KEY) {
                return res.status(500).json({
                    success: false,
                    message: "ICICI payment gateway configuration is missing on the server (ICICI_SECURE_KEY is not set in .env)."
                });
            }

            let returnURL = customReturnURL;
            if (!returnURL || returnURL.includes("localhost") || returnURL.includes("127.0.0.1") || returnURL.startsWith("http://") || /^\d+\.\d+\.\d+\.\d+/.test(returnURL.replace(/^https?:\/\//, ''))) {
                returnURL = serverConfig.ICICI_RETURN_URL || "https://safehandlifecare.com/api/payments/icici/callback";
            }

            const now = new Date();
            const utcTime = now.getTime() + (now.getTimezoneOffset() * 60000);
            const istTime = new Date(utcTime + (3600000 * 5.5));
            const pad = (n) => String(n).padStart(2, '0');
            const txnDate = `${istTime.getFullYear()}${pad(istTime.getMonth() + 1)}${pad(istTime.getDate())}${pad(istTime.getHours())}${pad(istTime.getMinutes())}${pad(istTime.getSeconds())}`;

            const reqData = {
                merchantId: serverConfig.ICICI_MERCHANT_ID,
                aggregatorID: serverConfig.ICICI_AGGREGATOR_ID,
                merchantTxnNo: orderId,
                amount: Number(amount).toFixed(2),
                currencyCode: "356",
                payType: "0",
                customerEmailID: customerEmail,
                transactionType: "SALE",
                returnURL: returnURL,
                txnDate: txnDate,
                customerMobileNo: customerMobile,
                customerName: customerName,
                addlParam1: referenceType || "DirectPayment",
                addlParam2: referenceId ? String(referenceId) : "000"
            };

            const sortedKeys = Object.keys(reqData).filter(k => k !== 'secureHash').sort();
            const hashText = sortedKeys.map(k => {
                const val = reqData[k];
                return (val !== null && val !== undefined) ? String(val) : '';
            }).join('');

            const crypto = require('crypto');
            const secureHash = crypto.createHmac('sha256', serverConfig.ICICI_SECURE_KEY).update(hashText).digest('hex');
            reqData.secureHash = secureHash;

            const transaction = await PaymentTransaction.create({
                orderId,
                userId: userId || null,
                referenceType,
                referenceId: referenceId || null,
                amount: Number(amount),
                gateway: "ICICI",
                paymentMethod: "ICICI_PG",
                customerName,
                customerPhone: customerMobile,
                customerEmail,
                status: "pending",
                gatewayResponse: {
                    billing_name: customerName,
                    billing_tel: customerMobile,
                    billing_email: customerEmail,
                    billing_address: billingAddress || "",
                    billing_city: billingCity || "",
                    billing_state: billingState || "",
                    billing_zip: billingZip || "",
                    clientRedirectUrl: clientRedirectUrl || "",
                    reqData
                }
            });

            // Sync with JobCard if applicable
            try {
                const { syncJobCardTransactions } = require("../services/jobcartservice");
                if (referenceType === "JobCard") {
                    await syncJobCardTransactions(referenceId);
                } else if (referenceType === "Enquiry") {
                    const JobCardModel = require("../modals/jobcartModel");
                    const jobCard = await JobCardModel.findOne({ inquiryId: referenceId });
                    if (jobCard) await syncJobCardTransactions(jobCard._id);
                }
            } catch (syncErr) {
                console.error("Failed to sync JobCard transactions during ICICI initiate:", syncErr.message);
            }

            console.log("Initiating ICICI PG Sale Request for Order:", orderId);
            const axios = require('axios');
            const response = await axios.post(serverConfig.ICICI_INITIATE_URL, reqData, {
                headers: { 'Content-Type': 'application/json' }
            });

            console.log("ICICI PG Sale Response:", response.data);

            if (response.data && response.data.responseCode === "R1000") {
                const redirectUrl = `${response.data.redirectURI}?tranCtx=${response.data.tranCtx}`;
                return res.status(200).json({
                    success: true,
                    gateway: "ICICI",
                    orderId,
                    redirectUrl,
                    paymentUrl: redirectUrl,
                    data: {
                        ...response.data,
                        orderId,
                        redirectUrl,
                        paymentUrl: redirectUrl,
                        transaction
                    }
                });
            } else {
                return res.status(400).json({
                    success: false,
                    gateway: "ICICI",
                    message: response.data?.message || `Initiate Sale failed with code: ${response.data?.responseCode}`,
                    data: response.data
                });
            }
        } else {
            // Kotak CCAvenue Flow
            const { KOTAK_MERCHANT_ID, KOTAK_ACCESS_CODE, KOTAK_WORKING_KEY, KOTAK_BASE_URL } = serverConfig;

            if (!KOTAK_MERCHANT_ID || !KOTAK_ACCESS_CODE || !KOTAK_WORKING_KEY) {
                return res.status(500).json({
                    success: false,
                    message: "Kotak payment gateway configuration is missing on the server."
                });
            }

            const transaction = await PaymentTransaction.create({
                orderId,
                userId: userId || null,
                referenceType,
                referenceId: referenceId || null,
                amount: Number(amount),
                gateway: "KOTAK",
                paymentMethod: "KOTAK_PG",
                customerName,
                customerPhone: customerMobile,
                customerEmail,
                status: "pending",
                gatewayResponse: {
                    billing_name: customerName,
                    billing_tel: customerMobile,
                    billing_email: customerEmail,
                    billing_address: billingAddress || "",
                    billing_city: billingCity || "",
                    billing_state: billingState || "",
                    billing_zip: billingZip || "",
                    clientRedirectUrl: clientRedirectUrl || ""
                }
            });

            // Sync to JobCard
            try {
                const { syncJobCardTransactions } = require("../services/jobcartservice");
                if (referenceType === "JobCard") {
                    await syncJobCardTransactions(referenceId);
                } else if (referenceType === "Enquiry") {
                    const JobCardModel = require("../modals/jobcartModel");
                    const jobCard = await JobCardModel.findOne({ inquiryId: referenceId });
                    if (jobCard) await syncJobCardTransactions(jobCard._id);
                }
            } catch (syncErr) {
                console.error("Failed to sync JobCard transactions during Kotak initiate:", syncErr.message);
            }

            const host = (req && typeof req.get === "function" ? req.get("host") : (req?.headers?.host || "")) || "";
            const forwardedProto = req?.headers ? req.headers["x-forwarded-proto"] : null;
            const protocol = (forwardedProto && typeof forwardedProto === "string")
                ? forwardedProto
                : (host.includes("api.safehandlifecare.com") ? "https" : (req?.protocol || "https"));

            const successUrl = `${protocol}://${host}/api/payments/success`;
            const cancelUrl = `${protocol}://${host}/api/payments/cancel`;

            let billingParams = "";
            if (customerName) billingParams += `&billing_name=${encodeURIComponent(customerName)}`;
            if (customerMobile) billingParams += `&billing_tel=${encodeURIComponent(customerMobile)}`;
            if (customerEmail) billingParams += `&billing_email=${encodeURIComponent(customerEmail)}`;
            if (billingAddress) billingParams += `&billing_address=${encodeURIComponent(billingAddress)}`;
            if (billingCity) billingParams += `&billing_city=${encodeURIComponent(billingCity)}`;
            if (billingState) billingParams += `&billing_state=${encodeURIComponent(billingState)}`;
            if (billingZip) billingParams += `&billing_zip=${encodeURIComponent(billingZip)}`;

            const gatewayAmount = amount ? Number(amount).toFixed(2) : "1.00";
            const plainTextRequest = `merchant_id=${KOTAK_MERCHANT_ID}&order_id=${orderId}&amount=${gatewayAmount}&currency=INR&redirect_url=${encodeURIComponent(successUrl)}&cancel_url=${encodeURIComponent(cancelUrl)}&language=EN${billingParams}`;

            const encRequest = paymentCrypto.encrypt(plainTextRequest, KOTAK_WORKING_KEY);
            const actionUrl = `${KOTAK_BASE_URL}/transaction/transaction.do?command=initiateTransaction`;

            return res.status(200).json({
                success: true,
                gateway: "KOTAK",
                data: {
                    orderId,
                    paymentUrl: actionUrl,
                    encRequest,
                    accessCode: KOTAK_ACCESS_CODE,
                    transaction
                }
            });
        }
    } catch (error) {
        console.error("Error in initiatePayment controller:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Common callback handler to decrypt and update database transaction
const processCallback = async (req, KOTAK_WORKING_KEY) => {
    const encResp = req.body.encResp;
    if (!encResp) {
        throw new Error("No encrypted response payload received from gateway.");
    }

    // Decrypt response
    const decryptedText = paymentCrypto.decrypt(encResp, KOTAK_WORKING_KEY);
    const responseParams = paymentCrypto.parseDecryptedString(decryptedText);

    const {
        order_id: orderId,
        tracking_id: trackingId,
        bank_ref_no: bankRefNo,
        order_status: orderStatus,
        failure_message: failureMessage,
        payment_mode: paymentMode,
        card_name: cardName
    } = responseParams;

    if (!orderId) {
        throw new Error("Invalid callback response: missing order_id.");
    }

    // Find and update transaction record
    const statusMap = {
        "Success": "success",
        "Failure": "failure",
        "Aborted": "aborted",
        "Invalid": "invalid"
    };

    const finalStatus = statusMap[orderStatus] || "invalid";

    const existingTxn = await PaymentTransaction.findOne({ orderId });
    const mergedResponse = {
        ...(existingTxn?.gatewayResponse || {}),
        ...responseParams
    };

    const updatedTxn = await PaymentTransaction.findOneAndUpdate(
        { orderId },
        {
            trackingId,
            bankRefNo,
            paymentMethod: paymentMode,
            cardName,
            status: finalStatus,
            failureMessage,
            gatewayResponse: mergedResponse
        },
        { new: true }
    );

    if (!updatedTxn) {
        throw new Error(`Transaction record not found for Order ID: ${orderId}`);
    }

    // Business Logic updates for successful payments
    if (finalStatus === "success") {
        if (updatedTxn.referenceType === "ProductOrder") {
            await ProductOrder.findByIdAndUpdate(updatedTxn.referenceId, {
                status: "confirmed",
                paymentId: trackingId || "PAID"
            });
        } else if (updatedTxn.referenceType === "JobCard") {
            // Automatically post to ClientPayment and calculate days covered
            try {
                await clientPaymentService.createClientPayment({
                    jobCardId: updatedTxn.referenceId.toString(),
                    amount: updatedTxn.amount,
                    paymentMethod: normalizePaymentMethod(paymentMode),
                    proofUrl: "",
                    userId: updatedTxn.userId ? updatedTxn.userId.toString() : undefined,
                    transactionId: trackingId || orderId,
                    isOnline: true
                });
            } catch (postError) {
                console.error("Error auto-posting online payment to ClientPayment:", postError.message);
            }
        } else if (updatedTxn.referenceType === "Enquiry") {
            await Enquiry.findByIdAndUpdate(updatedTxn.referenceId, {
                paymentStatus: "paid",
                transactionId: trackingId || orderId,
                paidAmount: updatedTxn.amount
            });
            // Auto-create ClientPayment for the associated JobCard if it exists
            try {
                const JobCardModel = require("../modals/jobcartModel");
                const jobCard = await JobCardModel.findOne({ inquiryId: updatedTxn.referenceId });
                if (jobCard) {
                    await clientPaymentService.createClientPayment({
                        jobCardId: jobCard._id.toString(),
                        amount: updatedTxn.amount,
                        paymentMethod: normalizePaymentMethod(paymentMode),
                        proofUrl: "",
                        userId: updatedTxn.userId ? updatedTxn.userId.toString() : undefined,
                        transactionId: trackingId || orderId,
                        isOnline: true
                    });
                }
            } catch (postError) {
                console.error("Error auto-posting Enquiry payment to ClientPayment:", postError.message);
            }
        } else if (updatedTxn.referenceType === "Order") {
            await Order.findByIdAndUpdate(updatedTxn.referenceId, {
                paymentStatus: "paid",
                paymentId: updatedTxn._id
            });
            const orderDoc = await Order.findById(updatedTxn.referenceId);
            if (orderDoc) {
                orderDoc.items.forEach(item => {
                    if (item.status === "pending") {
                        item.status = "confirmed";
                    }
                });
                await orderDoc.save();
            }
        }
    }
    // Sync status change to JobCard
    try {
        const { syncJobCardTransactions } = require("../services/jobcartservice");
        if (updatedTxn.referenceType === "JobCard") {
            await syncJobCardTransactions(updatedTxn.referenceId);
        } else if (updatedTxn.referenceType === "Enquiry") {
            const JobCardModel = require("../modals/jobcartModel");
            const jobCard = await JobCardModel.findOne({ inquiryId: updatedTxn.referenceId });
            if (jobCard) {
                await syncJobCardTransactions(jobCard._id);
            }
        }
    } catch (syncErr) {
        console.error("Failed to sync JobCard transactions during processCallback:", syncErr.message);
    }

    return updatedTxn;
};

// Headless Client Redirection (Zero visible backend UI - immediately forwards raw payment data to Mobile App / Web)
const redirectClientWithOutcome = (res, outcome, req = null) => {
    const host = (req && typeof req.get === "function" ? req.get("host") : (req?.headers?.host || "")) || "";
    const isProd = host.includes("api.safehandlifecare.com");
    const frontendUrl = isProd ? "https://www.safehandlifecare.com" : "http://localhost:3000";

    const params = new URLSearchParams({
        status: outcome.status || "invalid",
        orderId: outcome.orderId || "",
        amount: String(outcome.amount || "0.00"),
        trackingId: String(outcome.trackingId || ""),
        gateway: outcome.gateway || "ICICI",
        referenceType: outcome.referenceType || "",
        referenceId: outcome.referenceId ? String(outcome.referenceId) : "",
        message: outcome.message || ""
    }).toString();

    const deepLinkUrl = `safehand://payment-callback?${params}`;
    const webRedirectUrl = outcome.clientRedirectUrl 
        ? `${outcome.clientRedirectUrl}${outcome.clientRedirectUrl.includes('?') ? '&' : '?'}${params}`
        : `${frontendUrl}/payment-status?${params}`;

    // Return a clean, instantaneous headless redirect script (0ms execution, NO visible backend UI)
    // 1. Mobile app WebView intercepts safehand:// deep link immediately
    // 2. Web browsers instantly redirect to webRedirectUrl
    const html = `<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Processing Payment...</title>
    <script>
        (function() {
            var deepLink = "${deepLinkUrl}";
            var webUrl = "${webRedirectUrl}";
            var start = Date.now();
            window.location.href = deepLink;
            setTimeout(function() {
                if (Date.now() - start < 1500) {
                    window.location.href = webUrl;
                }
            }, 100);
        })();
    </script>
</head>
<body style="background:#0f172a;margin:0;padding:0;">
    <noscript><meta http-equiv="refresh" content="0;url=${webRedirectUrl}"></noscript>
</body>
</html>`;

    res.setHeader("Content-Type", "text/html");
    return res.status(200).send(html);
};

// Success postback redirect endpoint (Kotak)
const paymentSuccessRedirect = async (req, res) => {
    try {
        const { KOTAK_WORKING_KEY } = serverConfig;
        const transaction = await processCallback(req, KOTAK_WORKING_KEY);

        return redirectClientWithOutcome(
            res,
            {
                status: transaction.status,
                orderId: transaction.orderId,
                amount: transaction.amount,
                trackingId: transaction.trackingId,
                gateway: "KOTAK",
                referenceType: transaction.referenceType,
                referenceId: transaction.referenceId,
                message: "Payment processed successfully",
                clientRedirectUrl: transaction.gatewayResponse?.clientRedirectUrl
            },
            req
        );
    } catch (error) {
        console.error("Error in paymentSuccessRedirect controller:", error.message);
        return redirectClientWithOutcome(
            res,
            {
                status: "failure",
                orderId: "N/A",
                amount: "0.00",
                trackingId: "",
                gateway: "KOTAK",
                message: error.message
            },
            req
        );
    }
};

// Cancel postback redirect endpoint (Kotak)
const paymentCancelRedirect = async (req, res) => {
    try {
        const { KOTAK_WORKING_KEY } = serverConfig;
        const transaction = await processCallback(req, KOTAK_WORKING_KEY);

        return redirectClientWithOutcome(
            res,
            {
                status: transaction.status,
                orderId: transaction.orderId,
                amount: transaction.amount,
                trackingId: transaction.trackingId,
                gateway: "KOTAK",
                referenceType: transaction.referenceType,
                referenceId: transaction.referenceId,
                message: transaction.failureMessage || "Transaction aborted by user.",
                clientRedirectUrl: transaction.gatewayResponse?.clientRedirectUrl
            },
            req
        );
    } catch (error) {
        console.error("Error in paymentCancelRedirect controller:", error.message);
        return redirectClientWithOutcome(
            res,
            {
                status: "aborted",
                orderId: "N/A",
                amount: "0.00",
                trackingId: "",
                gateway: "KOTAK",
                message: error.message
            },
            req
        );
    }
};

// Get current payment transaction details
const getPaymentStatus = async (req, res) => {
    try {
        const { orderId } = req.params;
        const transaction = await PaymentTransaction.findOne({ orderId }).populate("userId", "name email phone");

        if (!transaction) {
            return res.status(404).json({
                success: false,
                message: `Transaction record not found for Order ID: ${orderId}`
            });
        }

        return res.status(200).json({
            success: true,
            data: transaction
        });
    } catch (error) {
        console.error("Error in getPaymentStatus controller:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Record a manual payment (cash / bank transfer upload) for an Enquiry booking by Admin
const recordManualBookingPayment = async (req, res) => {
    try {
        const { enquiryId, transactionId, amount, paymentMethod } = req.body;
        const proofUrl = req.file?.location || "";

        if (!enquiryId) {
            return res.status(400).json({
                success: false,
                message: "Missing required field: enquiryId is mandatory."
            });
        }

        const enquiry = await Enquiry.findById(enquiryId);
        if (!enquiry) {
            return res.status(404).json({
                success: false,
                message: "Enquiry not found."
            });
        }

        // Generate unique Order ID for database transaction logging
        const orderId = `TXN-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

        // Create transaction in PaymentTransaction schema
        const transaction = await PaymentTransaction.create({
            orderId,
            userId: enquiry.userId || null,
            referenceType: "Enquiry",
            referenceId: enquiryId,
            amount: Number(amount) || 0,
            gateway: "MANUAL",
            status: "success",
            paymentMethod: paymentMethod || "upi",
            trackingId: transactionId || "",
            proofUrl: proofUrl || ""
        });

        // Update the Enquiry document
        enquiry.paymentStatus = "paid";
        enquiry.transactionId = transactionId || orderId;
        enquiry.proofUrl = proofUrl || "";
        enquiry.paidAmount = Number(amount) || 0;
        await enquiry.save();

        // Auto-create ClientPayment for the associated JobCard if it exists
        try {
            const JobCardModel = require("../modals/jobcartModel");
            const jobCard = await JobCardModel.findOne({ inquiryId: enquiryId });
            if (jobCard) {
                const clientPaymentService = require("../services/clientPayementService");
                await clientPaymentService.createClientPayment({
                    jobCardId: jobCard._id.toString(),
                    amount: Number(amount) || 0,
                    paymentMethod: normalizePaymentMethod(paymentMethod),
                    proofUrl: proofUrl || "",
                    userId: enquiry.userId ? enquiry.userId.toString() : undefined,
                    transactionId: transactionId || orderId,
                    isOnline: false
                });
            }
        } catch (postError) {
            console.error("Error auto-posting manual Enquiry payment to ClientPayment:", postError.message);
        }

        // Sync manual booking payment transaction to JobCard
        try {
            const JobCardModel = require("../modals/jobcartModel");
            const { syncJobCardTransactions } = require("../services/jobcartservice");
            const jobCard = await JobCardModel.findOne({ inquiryId: enquiryId });
            if (jobCard) {
                await syncJobCardTransactions(jobCard._id);
            }
        } catch (syncErr) {
            console.error("Failed to sync JobCard transactions during recordManualBookingPayment:", syncErr.message);
        }

        return res.status(200).json({
            success: true,
            message: "Payment recorded successfully",
            data: {
                transaction,
                enquiry
            }
        });
    } catch (error) {
        console.error("Error in recordManualBookingPayment controller:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Get all payment transactions for Admin
const getAllTransactions = async (req, res) => {
    try {
        const transactions = await PaymentTransaction.find({}).sort({ createdAt: -1 });

        // Resolve additional names, phone, emails from Enquiries and Clients in bulk
        const enquiryIds = transactions
            .filter(t => t.referenceType === "Enquiry" && t.referenceId)
            .map(t => t.referenceId);
        const clientIds = transactions
            .filter(t => t.userId && t.userId.toString() !== "600000000000000000000001")
            .map(t => t.userId);

        const enquiries = await Enquiry.find({ _id: { $in: enquiryIds } }).select("name phone email");
        const clients = await Client.find({ _id: { $in: clientIds } }).select("name phone email");

        const enquiryMap = enquiries.reduce((acc, eq) => {
            acc[eq._id.toString()] = eq;
            return acc;
        }, {});

        const clientMap = clients.reduce((acc, c) => {
            acc[c._id.toString()] = c;
            return acc;
        }, {});

        const formattedTransactions = transactions.map(t => {
            const rawResponse = t.gatewayResponse || {};

            // Resolve user info from gatewayResponse, Enquiry, or Client
            const name = rawResponse.billing_name || enquiryMap[t.referenceId]?.name || clientMap[t.userId]?.name || "Guest";
            const phone = rawResponse.billing_tel || enquiryMap[t.referenceId]?.phone || clientMap[t.userId]?.phone || "N/A";
            const email = rawResponse.billing_email || enquiryMap[t.referenceId]?.email || clientMap[t.userId]?.email || "N/A";
            const orderStatus = rawResponse.order_status ? rawResponse.order_status.toLowerCase() : "pending";
            const getwayAmount = rawResponse.amount ? Number(rawResponse.amount) : t.amount;
            return {
                _id: t._id,
                orderId: t.orderId,
                trackingId: t.trackingId,
                bankRefNo: t.bankRefNo,
                amount: getwayAmount,
                status: orderStatus,
                paymentMethod: t.paymentMethod || rawResponse.payment_mode || "N/A",
                cardName: t.cardName || rawResponse.card_name || "N/A",
                referenceType: t.referenceType,
                referenceId: t.referenceId,
                failureMessage: t.failureMessage || rawResponse.failure_message || null,
                createdAt: t.createdAt,
                updatedAt: t.updatedAt,
                billingInfo: {
                    name,
                    phone,
                    email,
                    address: rawResponse.billing_address || "N/A",
                    city: rawResponse.billing_city || "N/A",
                    state: rawResponse.billing_state || "N/A",
                    zip: rawResponse.billing_zip || "N/A"
                },
                rawResponse: t.gatewayResponse
            };
        });

        return res.status(200).json({
            success: true,
            data: formattedTransactions
        });
    } catch (error) {
        console.error("Error in getAllTransactions controller:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Get payment transactions for the authenticated client or by userId query
const getUserTransactions = async (req, res) => {
    try {
        const userId = req.user?.id || req.query.userId;
        if (!userId) {
            return res.status(400).json({
                success: false,
                message: "User ID is required."
            });
        }

        const transactions = await PaymentTransaction.find({ userId }).sort({ createdAt: -1 });
        return res.status(200).json({
            success: true,
            data: transactions
        });
    } catch (error) {
        console.error("Error in getUserTransactions controller:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getPaymentByEnquiryId = async (req, res) => {
    try {
        const { enquiryId } = req.params;
        const transaction = await PaymentTransaction.findOne({ referenceId: enquiryId, referenceType: "Enquiry" });
        if (!transaction) {
            return res.status(404).json({ success: false, message: "Transaction record not found for this enquiry" });
        }
        return res.status(200).json({ success: true, data: transaction });
    } catch (error) {
        console.error("Error in getPaymentByEnquiryId controller:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const initiateIciciPayment = async (req, res) => {
    try {
        const {
            amount,
            name,
            billingName,
            email,
            billingEmail,
            phone,
            billingTel,
            billingAddress,
            billingCity,
            billingState,
            billingZip,
            returnURL: customReturnURL,
            clientRedirectUrl,
            referenceType,
            referenceId,
            userId,
            orderId: customOrderId
        } = req.body;

        if (!amount) {
            return res.status(400).json({
                success: false,
                message: "amount is mandatory."
            });
        }

        if (!serverConfig.ICICI_SECURE_KEY) {
            return res.status(500).json({
                success: false,
                message: "ICICI payment gateway configuration is missing on the server (ICICI_SECURE_KEY is not set in .env)."
            });
        }

        let returnURL = customReturnURL;
        // Strict production check: Never send localhost, numeric IPs, or http:// to ICICI gateway
        if (!returnURL || returnURL.includes("localhost") || returnURL.includes("127.0.0.1") || returnURL.startsWith("http://") || /^\d+\.\d+\.\d+\.\d+/.test(returnURL.replace(/^https?:\/\//, ''))) {
            returnURL = serverConfig.ICICI_RETURN_URL || "https://safehandlifecare.com/api/payments/icici/callback";
        }
        console.log("ICICI PG Request returnURL:", returnURL);

        const now = new Date();
        const utcTime = now.getTime() + (now.getTimezoneOffset() * 60000);
        const istTime = new Date(utcTime + (3600000 * 5.5));
        const pad = (n) => String(n).padStart(2, '0');
        const txnDate = `${istTime.getFullYear()}${pad(istTime.getMonth() + 1)}${pad(istTime.getDate())}${pad(istTime.getHours())}${pad(istTime.getMinutes())}${pad(istTime.getSeconds())}`;

        const merchantTxnNo = customOrderId || `ORD-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
        const customerName = (billingName || name || "Customer").trim();
        const customerMobile = (billingTel || phone || "9999999999").trim();
        const customerEmail = (billingEmail || email || "support@safehandlifecare.com").trim();

        const reqData = {
            merchantId: serverConfig.ICICI_MERCHANT_ID,
            aggregatorID: serverConfig.ICICI_AGGREGATOR_ID,
            merchantTxnNo: merchantTxnNo,
            amount: Number(amount).toFixed(2),
            currencyCode: "356",
            payType: "0",
            customerEmailID: customerEmail,
            transactionType: "SALE",
            returnURL: returnURL,
            txnDate: txnDate,
            customerMobileNo: customerMobile,
            customerName: customerName,
            addlParam1: referenceType || "DirectPayment",
            addlParam2: referenceId ? String(referenceId) : "000"
        };

        // Create a pending PaymentTransaction record in database
        let transaction = null;
        try {
            transaction = await PaymentTransaction.create({
                orderId: merchantTxnNo,
                userId: userId || null,
                referenceType: referenceType || "DirectPayment",
                referenceId: referenceId || null,
                amount: Number(amount),
                gateway: "ICICI",
                paymentMethod: "ICICI_PG",
                customerName,
                customerPhone: customerMobile,
                customerEmail,
                status: "pending",
                gatewayResponse: {
                    billing_name: customerName,
                    billing_tel: customerMobile,
                    billing_email: customerEmail,
                    billing_address: billingAddress || "",
                    billing_city: billingCity || "",
                    billing_state: billingState || "",
                    billing_zip: billingZip || "",
                    clientRedirectUrl: clientRedirectUrl || "",
                    reqData
                }
            });

            // Sync with JobCard if applicable
            if (referenceType === "JobCard" && referenceId) {
                const { syncJobCardTransactions } = require("../services/jobcartservice");
                await syncJobCardTransactions(referenceId);
            } else if (referenceType === "Enquiry" && referenceId) {
                const JobCardModel = require("../modals/jobcartModel");
                const jobCard = await JobCardModel.findOne({ inquiryId: referenceId });
                if (jobCard) {
                    const { syncJobCardTransactions } = require("../services/jobcartservice");
                    await syncJobCardTransactions(jobCard._id);
                }
            }
        } catch (dbErr) {
            console.error("Warning: Could not save initial ICICI PaymentTransaction record:", dbErr.message);
        }

        const sortedKeys = Object.keys(reqData).filter(k => k !== 'secureHash').sort();
        const hashText = sortedKeys.map(k => {
            const val = reqData[k];
            return (val !== null && val !== undefined) ? String(val) : '';
        }).join('');

        const crypto = require('crypto');
        const secureHash = crypto.createHmac('sha256', serverConfig.ICICI_SECURE_KEY).update(hashText).digest('hex');
        reqData.secureHash = secureHash;

        console.log("Initiating ICICI PG Sale Request:", JSON.stringify(reqData));

        const axios = require('axios');
        const response = await axios.post(serverConfig.ICICI_INITIATE_URL, reqData, {
            headers: {
                'Content-Type': 'application/json'
            }
        });

        console.log("ICICI PG Sale Response:", response.data);

        if (response.data && response.data.responseCode === "R1000") {
            const redirectUrl = `${response.data.redirectURI}?tranCtx=${response.data.tranCtx}`;
            return res.status(200).json({
                success: true,
                gateway: "ICICI",
                orderId: merchantTxnNo,
                redirectUrl,
                paymentUrl: redirectUrl,
                data: {
                    ...response.data,
                    orderId: merchantTxnNo,
                    redirectUrl,
                    paymentUrl: redirectUrl,
                    transaction
                }
            });
        } else {
            return res.status(400).json({
                success: false,
                gateway: "ICICI",
                message: response.data?.message || `Initiate Sale failed with code: ${response.data?.responseCode}`,
                data: response.data
            });
        }

    } catch (error) {
        console.error("Error in initiateIciciPayment:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const iciciCallback = async (req, res) => {
    try {
        const payload = { ...req.query, ...req.body };
        console.log("ICICI Callback received payload:", payload);

        const orderId = payload.merchantTxnNo || payload.orderId;
        const responseCode = (payload.responseCode || payload.respCode || payload.statusCode || "").toString();
        const rawStatus = (payload.status || payload.txnStatus || "").toString().toUpperCase();
        const respDesc = (payload.respDescription || payload.message || "").toString().toLowerCase();
        const trackingId = payload.bankTxnNo || payload.tranCtx || payload.gatewayTxnNo || payload.paymentID || "";

        // ICICI returns "0000" for successful payment callbacks, and "R1000" for initiate sale
        const isSuccess = responseCode === "0000" || 
                          responseCode === "R1000" || 
                          responseCode === "0" || 
                          responseCode === "00" || 
                          rawStatus === "SUCCESS" || 
                          rawStatus === "PAID" ||
                          respDesc.includes("success");
        const finalStatus = isSuccess ? "success" : "failure";

        let updatedTxn = null;
        if (orderId) {
            try {
                const existingTxn = await PaymentTransaction.findOne({ orderId });
                if (existingTxn) {
                    updatedTxn = await PaymentTransaction.findOneAndUpdate(
                        { orderId },
                        {
                            trackingId: trackingId || existingTxn.trackingId,
                            bankRefNo: payload.bankTxnNo || payload.bankRefNo || payload.txnID || payload.rrn || payload.gatewayTxnNo || existingTxn.bankRefNo,
                            gateway: "ICICI",
                            paymentMethod: normalizePaymentMethod(payload.payType || payload.paymentMode || "ICICI_PG"),
                            status: finalStatus,
                            failureMessage: isSuccess ? null : (payload.message || payload.respDescription || responseCode || "Payment Failed"),
                            gatewayResponse: { ...(existingTxn.gatewayResponse || {}), ...payload }
                        },
                        { new: true, returnDocument: 'after' }
                    );

                    // Execute business logic if payment succeeded
                    if (isSuccess && updatedTxn) {
                        if (updatedTxn.referenceType === "ProductOrder") {
                            await ProductOrder.findByIdAndUpdate(updatedTxn.referenceId, {
                                status: "confirmed",
                                paymentId: trackingId || "PAID"
                            });
                        } else if (updatedTxn.referenceType === "JobCard") {
                            try {
                                await clientPaymentService.createClientPayment({
                                    jobCardId: updatedTxn.referenceId.toString(),
                                    amount: updatedTxn.amount,
                                    paymentMethod: "Online",
                                    proofUrl: "",
                                    userId: updatedTxn.userId ? updatedTxn.userId.toString() : undefined,
                                    transactionId: trackingId || orderId,
                                    isOnline: true
                                });
                            } catch (postError) {
                                console.error("Error auto-posting ICICI payment to ClientPayment:", postError.message);
                            }
                        } else if (updatedTxn.referenceType === "Enquiry") {
                            await Enquiry.findByIdAndUpdate(updatedTxn.referenceId, {
                                paymentStatus: "paid",
                                transactionId: trackingId || orderId,
                                paidAmount: updatedTxn.amount
                            });
                            try {
                                const JobCardModel = require("../modals/jobcartModel");
                                const jobCard = await JobCardModel.findOne({ inquiryId: updatedTxn.referenceId });
                                if (jobCard) {
                                    await clientPaymentService.createClientPayment({
                                        jobCardId: jobCard._id.toString(),
                                        amount: updatedTxn.amount,
                                        paymentMethod: "Online",
                                        proofUrl: "",
                                        userId: updatedTxn.userId ? updatedTxn.userId.toString() : undefined,
                                        transactionId: trackingId || orderId,
                                        isOnline: true
                                    });
                                }
                            } catch (postError) {
                                console.error("Error auto-posting Enquiry ICICI payment to ClientPayment:", postError.message);
                            }
                        } else if (updatedTxn.referenceType === "Order") {
                            await Order.findByIdAndUpdate(updatedTxn.referenceId, {
                                paymentStatus: "paid",
                                paymentId: updatedTxn._id
                            });
                            const orderDoc = await Order.findById(updatedTxn.referenceId);
                            if (orderDoc) {
                                orderDoc.items.forEach(item => {
                                    if (item.status === "pending") item.status = "confirmed";
                                });
                                await orderDoc.save();
                            }
                        }

                        // Sync JobCard status
                        try {
                            const { syncJobCardTransactions } = require("../services/jobcartservice");
                            if (updatedTxn.referenceType === "JobCard") {
                                await syncJobCardTransactions(updatedTxn.referenceId);
                            } else if (updatedTxn.referenceType === "Enquiry") {
                                const JobCardModel = require("../modals/jobcartModel");
                                const jobCard = await JobCardModel.findOne({ inquiryId: updatedTxn.referenceId });
                                if (jobCard) {
                                    await syncJobCardTransactions(jobCard._id);
                                }
                            }
                        } catch (syncErr) {
                            console.error("Failed to sync JobCard during ICICI callback:", syncErr.message);
                        }
                    }
                }
            } catch (dbErr) {
                console.error("Error updating PaymentTransaction during ICICI callback:", dbErr.message);
            }
        }

        const txnAmount = updatedTxn?.amount || payload.amount || "0.00";
        const errorMsg = isSuccess ? "" : (payload.respDescription || payload.message || responseCode || "Transaction could not be completed");

        // Headless client redirection: No visible backend UI, immediate deep-link / web redirect with all data query params
        return redirectClientWithOutcome(
            res,
            {
                status: finalStatus,
                orderId: orderId || "N/A",
                amount: txnAmount,
                trackingId: trackingId,
                gateway: "ICICI",
                referenceType: updatedTxn?.referenceType || "",
                referenceId: updatedTxn?.referenceId || "",
                message: isSuccess ? "Payment Successful" : errorMsg,
                clientRedirectUrl: updatedTxn?.gatewayResponse?.clientRedirectUrl
            },
            req
        );
    } catch (error) {
        console.error("Error in iciciCallback:", error.message);
        return res.status(500).send("Error processing callback from payment gateway");
    }
};

// ICICI Status Check API (/pg/api/command)
const checkIciciStatus = async (req, res) => {
    try {
        const { merchantTxnNo } = req.params;
        if (!merchantTxnNo) {
            return res.status(400).json({
                success: false,
                message: "merchantTxnNo is required."
            });
        }

        if (!serverConfig.ICICI_SECURE_KEY) {
            return res.status(500).json({
                success: false,
                message: "ICICI payment gateway configuration is missing on the server (ICICI_SECURE_KEY is not configured in .env)."
            });
        }

        const reqData = {
            merchantId: serverConfig.ICICI_MERCHANT_ID,
            aggregatorID: serverConfig.ICICI_AGGREGATOR_ID,
            merchantTxnNo: merchantTxnNo,
            transactionType: "STATUS"
        };

        const sortedKeys = Object.keys(reqData).filter(k => k !== 'secureHash').sort();
        const hashText = sortedKeys.map(k => {
            const val = reqData[k];
            return (val !== null && val !== undefined) ? String(val) : '';
        }).join('');

        const crypto = require('crypto');
        const secureHash = crypto.createHmac('sha256', serverConfig.ICICI_SECURE_KEY).update(hashText).digest('hex');
        reqData.secureHash = secureHash;

        const axios = require('axios');
        const response = await axios.post(serverConfig.ICICI_STATUS_URL, reqData, {
            headers: {
                'Content-Type': 'application/json'
            }
        });

        return res.status(200).json({
            success: true,
            data: response.data
        });
    } catch (error) {
        console.error("Error in checkIciciStatus:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = {
    initiatePayment,
    paymentSuccessRedirect,
    paymentCancelRedirect,
    getPaymentStatus,
    recordManualBookingPayment,
    getAllTransactions,
    getUserTransactions,
    getPaymentByEnquiryId,
    initiateIciciPayment,
    iciciCallback,
    checkIciciStatus
};
