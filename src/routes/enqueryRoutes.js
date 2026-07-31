const express = require("express");
const router = express.Router();
const { authMiddleware, isPermission, optionalClientAuthMiddleware, clientAuthMiddleware } = require("../middleware/authmiddleware");
const {
    createEnquiry,
    updateEnquiry,
    updateEnquiryStatus,
    getAllEnquiries,
    getEnquiryById,
    deleteEnquiry,
    getEnquiriesByStatus,
    getEnquiriesByType,
    getEnquiryByTypeAndStatus,
    convertEnquiryStatus,
    getMyEnquiriesController
} = require("../controllers/enqueryController");

router.post("/", optionalClientAuthMiddleware, createEnquiry);
router.get("/client/my-enquiries", clientAuthMiddleware, getMyEnquiriesController);
router.get("/", authMiddleware, isPermission("enquiry", "view"), getAllEnquiries);
router.get("/status/:status", authMiddleware, isPermission("enquiry", "view"), getEnquiriesByStatus);
router.get("/type/:type", authMiddleware, isPermission("enquiry", "view"), getEnquiriesByType);
router.get("/type/:type/status/:status", authMiddleware, isPermission("enquiry", "view"), getEnquiryByTypeAndStatus);
router.get("/:id", authMiddleware, isPermission("enquiry", "view"), getEnquiryById);
router.put("/:id", authMiddleware, isPermission("enquiry", "update"), updateEnquiry);
router.patch("/:id/status", authMiddleware, isPermission("enquiry", "update"), updateEnquiryStatus);
router.delete("/:id", authMiddleware, isPermission("enquiry", "delete"), deleteEnquiry);
router.patch("/:id/convert", authMiddleware, isPermission("enquiry", "update"), convertEnquiryStatus);

module.exports = router;
