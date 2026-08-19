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

// Initiate payment transaction
const initiatePayment = async (req, res) => {
    try {
        const { amount, referenceType, referenceId, userId, billingName, billingTel, billingEmail, billingAddress, billingCity, billingState, billingZip } = req.body;
        console.log(req.body);
        if (!amount || !referenceType || !referenceId) {
            return res.status(400).json({
                success: false,
                message: "Missing required fields: amount, referenceType, referenceId, and userId are mandatory."
            });
        }

        const { KOTAK_MERCHANT_ID, KOTAK_ACCESS_CODE, KOTAK_WORKING_KEY, KOTAK_BASE_URL } = serverConfig;

        if (!KOTAK_MERCHANT_ID || !KOTAK_ACCESS_CODE || !KOTAK_WORKING_KEY) {
            return res.status(500).json({
                success: false,
                message: "Kotak payment gateway configuration is missing on the server."
            });
        }

        // Generate unique Order ID
        const orderId = `ORD-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

        // Create transaction in database
        const transaction = await PaymentTransaction.create({
            orderId,
            userId,
            referenceType,
            referenceId,
            amount,
            status: "pending",
            gatewayResponse: {
                billing_name: billingName || "",
                billing_tel: billingTel || "",
                billing_email: billingEmail || "",
                billing_address: billingAddress || "",
                billing_city: billingCity || "",
                billing_state: billingState || "",
                billing_zip: billingZip || ""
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
                if (jobCard) {
                    await syncJobCardTransactions(jobCard._id);
                }
            }
        } catch (syncErr) {
            console.error("Failed to sync JobCard transactions during initiatePayment:", syncErr.message);
        }

        // Setup dynamic callback URLs based on current host
        const host = req.get("host") || "";
        const forwardedProto = req.headers["x-forwarded-proto"];
        const protocol = (forwardedProto && typeof forwardedProto === "string")
            ? forwardedProto
            : (host.includes("api.safehandlifecare.com") ? "https" : req.protocol);

        const successUrl = `${protocol}://${host}/api/payments/success`;
        const cancelUrl = `${protocol}://${host}/api/payments/cancel`;

        // Build CCAvenue query parameter string
        let billingParams = "";
        if (billingName) billingParams += `&billing_name=${encodeURIComponent(billingName)}`;
        if (billingTel) billingParams += `&billing_tel=${encodeURIComponent(billingTel)}`;
        if (billingEmail) billingParams += `&billing_email=${encodeURIComponent(billingEmail)}`;
        if (billingAddress) billingParams += `&billing_address=${encodeURIComponent(billingAddress)}`;
        if (billingCity) billingParams += `&billing_city=${encodeURIComponent(billingCity)}`;
        if (billingState) billingParams += `&billing_state=${encodeURIComponent(billingState)}`;
        if (billingZip) billingParams += `&billing_zip=${encodeURIComponent(billingZip)}`;

        const gatewayAmount = amount ? amount : "1.00";
        const plainTextRequest = `merchant_id=${KOTAK_MERCHANT_ID}&order_id=${orderId}&amount=${gatewayAmount}&currency=INR&redirect_url=${encodeURIComponent(successUrl)}&cancel_url=${encodeURIComponent(cancelUrl)}&language=EN${billingParams}`;

        // Encrypt payload
        const encRequest = paymentCrypto.encrypt(plainTextRequest, KOTAK_WORKING_KEY);
        const actionUrl = `${KOTAK_BASE_URL}/transaction/transaction.do?command=initiateTransaction`;

        return res.status(200).json({
            success: true,
            data: {
                orderId,
                paymentUrl: actionUrl,
                encRequest,
                accessCode: KOTAK_ACCESS_CODE,
                transaction
            }
        });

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
                paymentId: trackingId || "PAID"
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

// Render payment outcome page
const renderOutcomePage = (res, title, status, orderId, amount, errorMsg = "", req = null) => {
    const isSuccess = status === "success";
    const statusColor = isSuccess ? "#00c853" : "#d50000";
    const statusIcon = isSuccess ? "✓" : "✗";

    const host = req ? (req.get("host") || "") : "api.safehandlifecare.com";
    const isProd = host.includes("api.safehandlifecare.com");
    const frontendUrl = isProd ? "https://www.safehandlifecare.com" : "http://localhost:3000";

    const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Payment Status</title>
        <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600;700&display=swap" rel="stylesheet">
        <style>
            body {
                font-family: 'Outfit', sans-serif;
                margin: 0;
                padding: 0;
                display: flex;
                align-items: center;
                justify-content: center;
                min-height: 100vh;
                background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
                color: #f8fafc;
            }
            .card {
                background: rgba(30, 41, 59, 0.7);
                backdrop-filter: blur(10px);
                border: 1px solid rgba(255, 255, 255, 0.1);
                border-radius: 24px;
                padding: 40px;
                width: 90%;
                max-width: 420px;
                text-align: center;
                box-shadow: 0 20px 40px rgba(0,0,0,0.3);
            }
            .icon-circle {
                width: 80px;
                height: 80px;
                background: ${statusColor}22;
                border: 2px solid ${statusColor};
                color: ${statusColor};
                font-size: 40px;
                font-weight: bold;
                border-radius: 50%;
                display: flex;
                align-items: center;
                justify-content: center;
                margin: 0 auto 24px auto;
                box-shadow: 0 0 20px ${statusColor}33;
            }
            h1 {
                font-size: 28px;
                margin: 0 0 12px 0;
                font-weight: 700;
            }
            .subtitle {
                color: #94a3b8;
                font-size: 16px;
                margin-bottom: 32px;
            }
            .details-box {
                background: rgba(15, 23, 42, 0.4);
                border-radius: 16px;
                padding: 20px;
                margin-bottom: 32px;
                text-align: left;
            }
            .detail-row {
                display: flex;
                justify-content: space-between;
                margin-bottom: 12px;
                font-size: 14px;
            }
            .detail-row:last-child {
                margin-bottom: 0;
            }
            .label {
                color: #64748b;
            }
            .value {
                font-weight: 600;
                color: #e2e8f0;
            }
            .error-message {
                color: #ef4444;
                font-size: 14px;
                margin-top: 12px;
            }
            .btn {
                background: linear-gradient(90deg, #3b82f6 0%, #1d4ed8 100%);
                border: none;
                color: white;
                padding: 16px 32px;
                font-size: 16px;
                font-weight: 600;
                border-radius: 12px;
                cursor: pointer;
                transition: all 0.3s ease;
                width: 100%;
                box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3);
            }
            .btn:hover {
                transform: translateY(-2px);
                box-shadow: 0 6px 20px rgba(59, 130, 246, 0.4);
            }
        </style>
    </head>
    <body>
        <div class="card">
            <div class="icon-circle">${statusIcon}</div>
            <h1>${title}</h1>
            <p class="subtitle">${isSuccess ? "Your payment was processed successfully." : "Your transaction could not be completed."}</p>
            
            <div class="details-box">
                <div class="detail-row">
                    <span class="label">Order ID</span>
                    <span class="value">${orderId || "N/A"}</span>
                </div>
                <div class="detail-row">
                    <span class="label">Amount</span>
                    <span class="value">₹${amount || "0.00"}</span>
                </div>
                ${errorMsg ? `<div class="error-message">Reason: ${errorMsg}</div>` : ""}
            </div>
            
            <button class="btn" onclick="returnToApp()">Return to App</button>
        </div>

        <script>
            function returnToApp() {
                // Try deep link first
                const start = Date.now();
                window.location.href = "safehand://payment-callback?status=${status}&orderId=${orderId}";
                
                // Fallback to web redirection if deep link is not handled
                setTimeout(function() {
                    if (Date.now() - start < 1500) {
                        window.location.href = "${frontendUrl}/payment-status?status=${status}&orderId=${orderId}";
                    }
                }, 1000);
            }
            
            // Automatically execute deep link after 3 seconds for seamless transition
            setTimeout(returnToApp, 3000);
        </script>
    </body>
    </html>
    `;
    res.setHeader("Content-Type", "text/html");
    return res.status(isSuccess ? 200 : 400).send(html);
};

// Success postback redirect endpoint
const paymentSuccessRedirect = async (req, res) => {
    try {
        const { KOTAK_WORKING_KEY } = serverConfig;
        const transaction = await processCallback(req, KOTAK_WORKING_KEY);

        return renderOutcomePage(
            res,
            "Payment Successful!",
            transaction.status,
            transaction.orderId,
            transaction.amount,
            "",
            req
        );
    } catch (error) {
        console.error("Error in paymentSuccessRedirect controller:", error.message);
        return renderOutcomePage(
            res,
            "Payment Failed",
            "failure",
            "N/A",
            "0.00",
            error.message,
            req
        );
    }
};

// Cancel postback redirect endpoint
const paymentCancelRedirect = async (req, res) => {
    try {
        const { KOTAK_WORKING_KEY } = serverConfig;
        const transaction = await processCallback(req, KOTAK_WORKING_KEY);

        return renderOutcomePage(
            res,
            "Payment Cancelled",
            transaction.status,
            transaction.orderId,
            transaction.amount,
            transaction.failureMessage || "Transaction aborted by user.",
            req
        );
    } catch (error) {
        console.error("Error in paymentCancelRedirect controller:", error.message);
        return renderOutcomePage(
            res,
            "Payment Cancelled",
            "aborted",
            "N/A",
            "0.00",
            error.message,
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
            referenceType: "Enquiry",
            referenceId: enquiryId,
            amount: Number(amount) || 0,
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
        const { amount, name, email, phone, returnURL: customReturnURL } = req.body;

        const host = req.get("host") || "";
        const forwardedProto = req.headers["x-forwarded-proto"];
        const protocol = (forwardedProto && typeof forwardedProto === "string")
            ? forwardedProto
            : (host.includes("api.safehandlifecare.com") ? "https" : req.protocol);
        const defaultReturnURL = `${protocol}://${host}/api/payments/icici/callback`;
        const returnURL = customReturnURL || defaultReturnURL;

        const now = new Date();
        const utcTime = now.getTime() + (now.getTimezoneOffset() * 60000);
        const istTime = new Date(utcTime + (3600000 * 5.5));
        const pad = (n) => String(n).padStart(2, '0');
        const txnDate = `${istTime.getFullYear()}${pad(istTime.getMonth() + 1)}${pad(istTime.getDate())}${pad(istTime.getHours())}${pad(istTime.getMinutes())}${pad(istTime.getSeconds())}`;

        const reqData = {
            merchantId: serverConfig.ICICI_MERCHANT_ID,
            aggregatorID: serverConfig.ICICI_AGGREGATOR_ID,
            merchantTxnNo: `TXN-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
            amount: Number(amount || 2.0).toFixed(2),
            currencyCode: "356",
            payType: "0",
            customerEmailID: email || "abc@gmail.com",
            transactionType: "SALE",
            returnURL: returnURL,
            txnDate: txnDate,
            customerMobileNo: phone || "1234567898",
            customerName: name || "Narayan",
            addlParam1: "000",
            addlParam2: "111"
        };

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
                redirectUrl,
                data: response.data
            });
        } else {
            return res.status(400).json({
                success: false,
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
        console.log("ICICI Callback body:", req.body);
        console.log("ICICI Callback query:", req.query);

        const host = req.get("host") || "";
        const isProd = host.includes("api.safehandlifecare.com");
        const frontendUrl = isProd ? "https://www.safehandlifecare.com" : "http://localhost:3000";

        // Merge body and query params
        const params = new URLSearchParams({
            ...req.query,
            ...req.body
        });

        // Redirect back to the frontend testing page
        return res.redirect(`${frontendUrl}/testing-payment?${params.toString()}`);
    } catch (error) {
        console.error("Error in iciciCallback:", error.message);
        return res.status(500).send("Error processing callback from payment gateway");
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
    iciciCallback
};
