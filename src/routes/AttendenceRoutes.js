const express = require("express");
const AttendanceController = require("../controllers/AttendenceController");
const { allowAnyAuth, authMiddleware, isPermission } = require("../middleware/authmiddleware");
const router = express.Router();

router.post("/request-otp", allowAnyAuth, AttendanceController.requestAttendanceOtpController);
router.post("/verify-otp", allowAnyAuth, AttendanceController.verifyAttendanceOtpController);
router.get("/worker/:workerId", allowAnyAuth, AttendanceController.getAttendanceByWorkerIdController);
router.get("/worker/:workerId/jobs", allowAnyAuth, AttendanceController.getWorkerAssignedJobsController);
router.get("/job-card/:jobCardId", allowAnyAuth, AttendanceController.getAttendanceByJobCardIdController);
router.get("/job-card/:jobCardId/worker/:workerId", allowAnyAuth, AttendanceController.getAttendanceByJobCardIdAndWorkerIdController);
router.get("/date/:date", allowAnyAuth, AttendanceController.getAttendanceByDateController);
router.put("/:id", authMiddleware, isPermission("attendance", "update"), AttendanceController.updateAttendanceController);
router.delete("/:id", authMiddleware, isPermission("attendance", "delete"), AttendanceController.deleteAttendanceController);
router.get("/", authMiddleware, isPermission("attendance", "view"), AttendanceController.getAllWorkersAttendanceController);

module.exports = router;
