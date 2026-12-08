const express = require("express");
const router = express.Router();
const rentalOrderController = require("../controllers/rentalOrderController");
const { authMiddleware, clientAuthMiddleware, allowAnyAuth, isPermission } = require("../middleware/authmiddleware");

// 1. Create a rental order (Admin or Client) with AWS S3 upload for KYC & Installation photos
router.post("/create", allowAnyAuth, rentalOrderController.uploadRentalImages, rentalOrderController.createRentalOrderController);
router.post("/", allowAnyAuth, rentalOrderController.uploadRentalImages, rentalOrderController.createRentalOrderController);

// 2. Client Portal: Get my active rented equipment
router.get("/my-rentals", clientAuthMiddleware, rentalOrderController.getMyRentalOrdersController);
router.get("/user", allowAnyAuth, rentalOrderController.getMyRentalOrdersController);

// 3. Admin: Get all rental orders with filters & pagination
router.get("/all", authMiddleware, isPermission(["rentalOrder", "rental"], "view"), rentalOrderController.getAllRentalOrdersController);
router.get("/", authMiddleware, isPermission(["rentalOrder", "rental"], "view"), rentalOrderController.getAllRentalOrdersController);

// 4. Get single rental order by ID or Order Number
router.get("/:id", allowAnyAuth, rentalOrderController.getRentalOrderByIdController);

// 5. Record balance / manual payment for an order
router.post("/:id/payment", allowAnyAuth, rentalOrderController.recordRentalPaymentController);
router.post("/:id/pay-balance", allowAnyAuth, rentalOrderController.recordRentalPaymentController);

// 6. Renew a rental order (settle overdue + extend tenure + renew/add/complete items)
router.post("/renew", allowAnyAuth, rentalOrderController.renewRentalOrderController);
router.post("/:id/renew", allowAnyAuth, rentalOrderController.renewRentalOrderController);

// 7. Admin: Update order status (active, completed, returned, etc.)
router.patch("/:id/status", authMiddleware, isPermission(["rentalOrder", "rental"], "update"), rentalOrderController.updateRentalOrderStatusController);

module.exports = router;

