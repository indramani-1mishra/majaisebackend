const express = require("express");
const router = express.Router();
const paymentController = require("../controllers/paymentController");
const { allowAnyAuth } = require("../middleware/authmiddleware");

// Initiate payment transaction - Secured (Client / Admin / Worker can initiate)
router.post("/initiate", allowAnyAuth, paymentController.initiatePayment);

// Success callback redirect from Kotak gateway - Public (invoked by browser redirect POST)
router.post("/success", express.urlencoded({ extended: true }), paymentController.paymentSuccessRedirect);

// Cancel callback redirect from Kotak gateway - Public (invoked by browser redirect POST)
router.post("/cancel", express.urlencoded({ extended: true }), paymentController.paymentCancelRedirect);

// Get current payment transaction status - Secured
router.get("/status/:orderId", allowAnyAuth, paymentController.getPaymentStatus);

module.exports = router;
