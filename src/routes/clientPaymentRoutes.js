const express = require("express");
const router = express.Router();
const clientPaymentController = require("../controllers/ClientPaymentController");
const upload = require("../middleware/multer");
const { authMiddleware, isPermission } = require("../middleware/authmiddleware");

// Create payment
router.post("/", upload.single("proofUrl"), clientPaymentController.createClientPayment);

// Get today's due payments (Admin Panel Alert)
router.get("/due/today", authMiddleware, isPermission("payment", "view"), clientPaymentController.getTodayDuePayments);

// Get all payments (with pagination)
router.get("/", clientPaymentController.getAllClientPayments);

// Get payments for a specific JobCard
router.get("/jobcard/:jobCardId", authMiddleware, isPermission("payment", "view"), clientPaymentController.getClientPaymentsByJobCardId);

// Delete payment
router.delete("/:id", clientPaymentController.deleteClientPayment);

// Get received payment by date
router.get("/reports/received-by-date", clientPaymentController.getReceivedPaymentByDate);

// Get pending client amount by date
router.get("/reports/pending-by-date", clientPaymentController.pendingClientRemainingAmountbydate);

// Extend date
router.put("/extend-date", clientPaymentController.extendDate);

module.exports = router;
