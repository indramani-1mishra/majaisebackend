const express = require('express');
const router = express.Router();
const { authMiddleware, isPermission } = require("../middleware/authmiddleware");
const {
    createJobCardController,
    updateJobCardController,
    deleteJobCardController,
    getAllJobCardsController,
    getJobCardByIdController,
    addWorkerToJobCardController,
    removeWorkerFromJobCardController,
    assignWorkerToJobCardController,
    replaceWorkerInJobCardController,
    getJobCardsByWorkerIdController,
    getJobCardsByStatusController,
    getJobCardsByStatusAndWorkerIdController,
    completeJobCardController,
    updateTrackingStatusController,
    getJobCardByAshindStatusController
} = require("../controllers/jobCartController");

// ----------------------------------------------------
// ADMIN ROUTES (Requires Admin Auth)
// ----------------------------------------------------
router.post("/", authMiddleware, isPermission("jobCard", "create"), createJobCardController);
router.get("/", authMiddleware, isPermission("jobCard", "view"), getAllJobCardsController);

router.get("/profit", authMiddleware, isPermission("jobCard", "view"), getJobCardByAshindStatusController);
router.get("/:id", authMiddleware, isPermission("jobCard", "view"), getJobCardByIdController);
router.put("/:id", authMiddleware, isPermission("jobCard", "update"), updateJobCardController);
router.delete("/:id", authMiddleware, isPermission("jobCard", "delete"), deleteJobCardController);

// Admin Action: Finalize one worker for the Job
router.post("/:id/assign", authMiddleware, isPermission("jobCard", "assign"), assignWorkerToJobCardController);
router.post("/:id/replace", authMiddleware, isPermission("jobCard", "assign"), replaceWorkerInJobCardController);

router.get("/status/:status", authMiddleware, isPermission("jobCard", "view"), getJobCardsByStatusController);



// ----------------------------------------------------
// WORKER APP ROUTES (Flutter App)
// (Add your worker token middleware here later!)
// ----------------------------------------------------

// Worker hits this when clicking "Interested"
router.post("/:id/interested", addWorkerToJobCardController);

// Worker hits this when clicking "Not Interested"
router.post("/:id/not-interested", removeWorkerFromJobCardController);

router.get("/worker/:workerId", getJobCardsByWorkerIdController);
router.get("/status/:status/worker/:workerId", getJobCardsByStatusAndWorkerIdController);
router.put("/:id/complete", completeJobCardController);
router.put("/:id/tracking-status", updateTrackingStatusController);

module.exports = router;
