const express = require("express");
const router = express.Router();
const workerController = require("../controllers/workerController");
const upload = require("../middleware/multer");
const { authMiddleware, optionalAdminAuth, allowAnyAuth, workerAuthMiddleware, isPermission } = require("../middleware/authmiddleware");

// Create Worker - Admin only (or worker self-registration)
router.post(
    "/create",
    optionalAdminAuth,
    upload.fields([
        { name: "image", maxCount: 1 },
        { name: "documents", maxCount: 10 },
        { name: "scanner", maxCount: 1 }
    ]),
    workerController.createWorkerController
);
router.get("/getbyphone/:phone", allowAnyAuth, workerController.getWorkerByPhoneController);
router.get("/getbyemail/:email", allowAnyAuth, workerController.getWorkerByEmailController);

<<<<<<< HEAD
// Worker Matchmaking Engine (GET & POST)
router.get("/match-booking", allowAnyAuth, workerController.matchBookingWorkersController);
router.post("/match-booking", allowAnyAuth, workerController.matchBookingWorkersController);

// Dedicated Worker Matching API Endpoints
router.get("/match-jobcard/:jobCardId", allowAnyAuth, workerController.matchJobCardWorkersController);
router.get("/match-quick-enquiry/:quickEnquiryId", allowAnyAuth, workerController.matchQuickEnquiryWorkersController);
router.get("/match-service-enquiry/:serviceEnquiryId", allowAnyAuth, workerController.matchServiceEnquiryWorkersController);

=======
>>>>>>> c2dd178125b20428aed88532d766f01926371f03

// Update Worker - Admin only
router.put(
    "/update/:id",
    allowAnyAuth,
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

// 1. Dedicated Matching in JobCard
router.get("/match-jobcard/:jobCardId", authMiddleware, isPermission("worker", "view"), workerController.matchWorkersForJobCardController);
router.get("/match-jobcard", authMiddleware, isPermission("worker", "view"), workerController.matchWorkersForJobCardController);
router.get("/match/jobcard/:jobCardId", authMiddleware, isPermission("worker", "view"), workerController.matchWorkersForJobCardController);
router.post("/match-jobcard", authMiddleware, isPermission("worker", "view"), workerController.matchWorkersForJobCardController);

// 2. Dedicated Matching in Quick Enquiry
router.get("/match-quick-enquiry/:enquiryId", authMiddleware, isPermission("worker", "view"), workerController.matchWorkersForQuickEnquiryController);
router.get("/match-quick-enquiry", authMiddleware, isPermission("worker", "view"), workerController.matchWorkersForQuickEnquiryController);
router.get("/match/quick-enquiry/:enquiryId", authMiddleware, isPermission("worker", "view"), workerController.matchWorkersForQuickEnquiryController);
router.post("/match-quick-enquiry", authMiddleware, isPermission("worker", "view"), workerController.matchWorkersForQuickEnquiryController);

// 3. Dedicated Matching in Service Enquiry
router.get("/match-service-enquiry/:enquiryId", authMiddleware, isPermission("worker", "view"), workerController.matchWorkersForServiceEnquiryController);
router.get("/match-service-enquiry", authMiddleware, isPermission("worker", "view"), workerController.matchWorkersForServiceEnquiryController);
router.get("/match/service-enquiry/:enquiryId", authMiddleware, isPermission("worker", "view"), workerController.matchWorkersForServiceEnquiryController);
router.post("/match-service-enquiry", authMiddleware, isPermission("worker", "view"), workerController.matchWorkersForServiceEnquiryController);
// Get Worker by ID - Admin/Worker authorized
router.get("/get/:id", allowAnyAuth, workerController.getWorkerByIdController);

// Delete Worker - Admin only
router.delete("/delete/:id", authMiddleware, isPermission("worker", "delete"), workerController.deleteWorkerController);

router.get("/free", authMiddleware, isPermission("worker", "view"), workerController.getFreeWorkersController);
router.get("/pending-approvals", authMiddleware, isPermission("worker", "view"), workerController.getWorkersPendingApprovalController);

// Filter workers by admin who created them
router.get("/by-admin/:adminId", authMiddleware, allowAnyAuth, workerController.getWorkersByAdminIdController);

// Filter workers by busy status: "busy" or "free"
router.get("/by-status/:status", authMiddleware, allowAnyAuth, workerController.getWorkersByBusyStatusController);

// Filter workers by createdAt date range
router.get("/by-date", authMiddleware, allowAnyAuth, workerController.getWorkersByDateRangeController);

// Respond to checkin call notification (Yes/No)
router.post("/respond-checkin-alert", allowAnyAuth, workerController.respondToCheckInAlertController);

// Worker Self-Registration & Onboarding Routes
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

// Admin Approval Route
router.put(
    "/admin-approve/:id",
    authMiddleware,
    isPermission("worker", "assign"),
    workerController.adminApproveWorkerController
);

module.exports = router;
