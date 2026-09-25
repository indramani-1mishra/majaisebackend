const express = require("express");
const router = express.Router();
const invoiceController = require("../controllers/invoiceController");
const { authMiddleware, isPermission } = require("../middleware/authmiddleware");

router.post("/", authMiddleware, isPermission("invoice", "create"), invoiceController.createInvoiceController);
router.get("/", authMiddleware, isPermission("invoice", "view"), invoiceController.getAllInvoicesController);
router.get("/date-range", authMiddleware, isPermission("invoice", "view"), invoiceController.getInvoiceByDateRangeController);
router.get("/search/client", authMiddleware, isPermission("invoice", "view"), invoiceController.getInvoiceByClientNameOrNumberController);
router.get("/:id", authMiddleware, isPermission("invoice", "view"), invoiceController.getInvoiceByIdController);
router.get("/number/:invoiceNumber", authMiddleware, isPermission("invoice", "view"), invoiceController.getInvoiceByInvoiceNumberController);
router.get("/jobcard/:jobCardId", authMiddleware, isPermission("invoice", "view"), invoiceController.getInvoicesByJobCardIdController);
router.get("/payment/:clientPaymentId", authMiddleware, isPermission("invoice", "view"), invoiceController.getInvoicesByClientPaymentIdController);
router.put("/:id", authMiddleware, isPermission("invoice", "update"), invoiceController.updateInvoiceController);
router.delete("/:id", authMiddleware, isPermission("invoice", "delete"), invoiceController.deleteInvoiceController);

module.exports = router;
