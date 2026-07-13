const express = require("express");
const router = express.Router();
const paymentController = require("../controllers/paymentController");
const { allowAnyAuth } = require("../middleware/authmiddleware");
const upload = require("../middleware/multer");

// Initiate payment transaction - Secured (Client / Admin / Worker can initiate)
router.post("/initiate", allowAnyAuth, paymentController.initiatePayment);

// Success callback redirect from Kotak gateway - Public (invoked by browser redirect POST)
router.post("/success", express.urlencoded({ extended: true }), paymentController.paymentSuccessRedirect);

// Cancel callback redirect from Kotak gateway - Public (invoked by browser redirect POST)
router.post("/cancel", express.urlencoded({ extended: true }), paymentController.paymentCancelRedirect);

// Get current payment transaction status - Secured
router.get("/status/:orderId", allowAnyAuth, paymentController.getPaymentStatus);

// Record manual booking payment by Admin
router.post("/record-manual-booking-payment", allowAnyAuth, upload.single("proof"), paymentController.recordManualBookingPayment);

module.exports = router;
