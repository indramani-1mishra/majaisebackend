const express = require("express");
const router = express.Router();
const workerController = require("../controllers/workerController");
const upload = require("../middleware/multer");
const { authMiddleware, allowAnyAuth, workerAuthMiddleware, isPermission } = require("../middleware/authmiddleware");

// Create Worker - Admin only
router.post(
    "/create",
    authMiddleware,
    isPermission("worker", "create"),
    upload.fields([
        { name: "image", maxCount: 1 },
        { name: "documents", maxCount: 10 },
        { name: "scanner", maxCount: 1 }
    ]),
    workerController.createWorkerController
);
router.get("/getbyphone/:phone", authMiddleware, isPermission("worker", "view"), workerController.getWorkerByPhoneController);
router.get("/getbyemail/:email", authMiddleware, isPermission("worker", "view"), workerController.getWorkerByEmailController);


// Update Worker - Admin only
router.put(
    "/update/:id",
    authMiddleware,
    isPermission("worker", "update"),
    upload.fields([
        { name: "image", maxCount: 1 },
        { name: "documents", maxCount: 10 },
        { name: "scanner", maxCount: 1 }
    ]),
    workerController.updateWorkerController
);

// Get All Workers - Admin only 
// (If you want staff or frontend to see this without admin login, you can remove isAdmin or authMiddleware)
router.get("/getall", authMiddleware, isPermission("worker", "view"), workerController.getAllWorkersController);

// Get Worker by ID - Admin only
router.get("/get/:id", authMiddleware, isPermission("worker", "view"), workerController.getWorkerByIdController);

// Delete Worker - Admin only
router.delete("/delete/:id", authMiddleware, isPermission("worker", "delete"), workerController.deleteWorkerController);

router.get("/free", authMiddleware, isPermission("worker", "view"), workerController.getFreeWorkersController);

// Filter workers by admin who created them
router.get("/by-admin/:adminId", authMiddleware, isPermission("worker", "view"), workerController.getWorkersByAdminIdController);

// Filter workers by busy status: "busy" or "free"
router.get("/by-status/:status", authMiddleware, isPermission("worker", "view"), workerController.getWorkersByBusyStatusController);

// Filter workers by createdAt date range
router.get("/by-date", authMiddleware, isPermission("worker", "view"), workerController.getWorkersByDateRangeController);

// Respond to checkin call notification (Yes/No)
router.post("/respond-checkin-alert", allowAnyAuth, workerController.respondToCheckInAlertController);

// 🚪 Worker Self-Registration & Onboarding Routes
router.put(
    "/complete-registration",
    workerAuthMiddleware,
    workerController.completeWorkerSelfRegistrationController
);

// NOTE: Test submission is handled securely at POST /api/questions/submit-test
// (backend grades the answers - client never gets correct answers)

router.put(
    "/bank-details",
    workerAuthMiddleware,
    upload.fields([{ name: "scanner", maxCount: 1 }]),
    workerController.updateBankDetailsController
);

router.put(
    "/documents",
    workerAuthMiddleware,
    upload.fields([{ name: "documents", maxCount: 10 }]),
    workerController.uploadDocumentsController
);

// 👑 Admin Approval Route
router.put(
    "/admin-approve/:id",
    authMiddleware,
    isPermission("worker", "approve"),
    workerController.adminApproveWorkerController
);

module.exports = router;
