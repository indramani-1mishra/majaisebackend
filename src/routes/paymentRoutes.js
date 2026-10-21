const express = require("express");
const router = express.Router();
const paymentController = require("../controllers/paymentController");
const { allowAnyAuth, authMiddleware, isPermission } = require("../middleware/authmiddleware");
const upload = require("../middleware/multer");

// Initiate payment transaction - Secured (Client / Admin / Worker can initiate)
router.post("/initiate", paymentController.initiatePayment);

// Success callback redirect from Kotak gateway - Public (invoked by browser redirect POST)
router.post("/success", express.urlencoded({ extended: true }), paymentController.paymentSuccessRedirect);

// Cancel callback redirect from Kotak gateway - Public (invoked by browser redirect POST)
router.post("/cancel", express.urlencoded({ extended: true }), paymentController.paymentCancelRedirect);

// Get current payment transaction status - Secured
router.get("/status/:orderId", paymentController.getPaymentStatus);

// Record manual booking payment by Admin
router.post("/record-manual-booking-payment", upload.single("proof"), paymentController.recordManualBookingPayment);

// Get all gateway transactions for Admin - Secured
router.get("/all-transactions", authMiddleware, isPermission("payment", "view"), paymentController.getAllTransactions);

// Get all payment transactions for the authenticated client or by userId query - Secured
router.get("/user-transactions", allowAnyAuth, paymentController.getUserTransactions);

// Get payment transaction by enquiryId - Public/Secured
router.get("/enquiry/:enquiryId", paymentController.getPaymentByEnquiryId);

// ICICI Orange Payment Gateway Routes
router.post("/icici/initiate", paymentController.initiateIciciPayment);
router.post("/icici/callback", express.urlencoded({ extended: true }), paymentController.iciciCallback);
router.get("/icici/status/:merchantTxnNo", paymentController.checkIciciStatus);

// Universal status reconciliation / check with gateway (Kotak & ICICI)
router.post("/sync-status/:orderId", allowAnyAuth, paymentController.syncTransactionStatus);
router.get("/sync-status/:orderId", allowAnyAuth, paymentController.syncTransactionStatus);

module.exports = router;
