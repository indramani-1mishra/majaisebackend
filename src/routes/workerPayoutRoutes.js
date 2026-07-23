const express = require("express");
const router = express.Router();
const workerPayoutController = require("../controllers/WorkerPayoutController");
const upload = require("../middleware/multer");
const { authMiddleware, isPermission, workerAuthMiddleware, allowAnyAuth } = require("../middleware/authmiddleware");

/**
 * @section Worker Endpoints
 */

// 1. Worker: Request to pay (Worker only)
router.post("/request", workerAuthMiddleware, workerPayoutController.requestPayoutController);

// 2. Worker: Get balance breakdown (Worker or Admin)
router.get("/balance", allowAnyAuth, workerPayoutController.getWorkerBalanceController);

// 3. Worker: Get payment history (Worker or Admin)
router.get("/history/:workerId", allowAnyAuth, workerPayoutController.getWorkerHistory);


/**
 * @section Admin Endpoints
 */

// 4. Admin: Get all pending requests
router.get("/pending", authMiddleware, isPermission("payout", "view"), workerPayoutController.getPendingPayoutRequestsController);

// 5. Admin: Get summary of all worker payables (Bulk overview)
router.get("/admin/summary", authMiddleware, isPermission("payout", "view"), workerPayoutController.getAdminAllWorkersPayablesController);

// 6. Admin: Get all paid/approved payouts (History)
router.get("/paid", authMiddleware, isPermission("payout", "view"), workerPayoutController.getPaidPayoutsController);

// 7. Admin: Approve a pending request
router.put("/approve/:id", authMiddleware, isPermission("payout", "approve"), upload.single("paymentproof"), workerPayoutController.approvePayoutRequestController);

// 8. Admin: Mark as paid manually (Create Payout)
router.post("/", authMiddleware, isPermission("payout", "create"), upload.single("paymentproof"), workerPayoutController.createWorkerPayout);

// 9. Admin/Worker: Get due balance (Legacy endpoint)
router.get("/due", allowAnyAuth, workerPayoutController.getWorkerPayoutDue);

// 10. Admin: Get latest paid payout for a worker / job
router.get("/latest-paid", authMiddleware, isPermission("payout", "view"), workerPayoutController.getLatestPaidPayoutController);
router.get("/latest-paid-deduction", authMiddleware, isPermission("payout", "view"), workerPayoutController.getLatestPaidDeductionController);

// 11. Admin: Reverse a paid payout
router.delete("/:id", authMiddleware, isPermission("payout", "delete"), workerPayoutController.reverseWorkerPayoutController);

// 12. Admin: Get all payouts by date
router.get("/reports/payout-by-date", authMiddleware, isPermission("payout", "view"), workerPayoutController.getAllPayoutByDateController);

// 13. Admin: Reject a pending payout request
router.put("/reject/:id", authMiddleware, isPermission("payout", "approve"), workerPayoutController.rejectPayoutRequestController);

module.exports = router;
