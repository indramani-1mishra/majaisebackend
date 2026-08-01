const express = require("express");
const router = express.Router();
const orderController = require("../controllers/orderController");
const { authMiddleware, isPermission, clientAuthMiddleware } = require("../middleware/authmiddleware");

// User routes
router.post("/direct", clientAuthMiddleware, orderController.createDirectOrderController);
router.get("/my-orders", clientAuthMiddleware, orderController.getMyOrdersController);
router.post("/renew", clientAuthMiddleware, orderController.renewRentalController);

// Admin / General routes
router.get("/all", authMiddleware, isPermission("order", "view"), orderController.getAllOrdersController);
router.get("/:id", authMiddleware, isPermission("order", "view"), orderController.getOrderByIdController);
router.patch("/:id/status", authMiddleware, isPermission("order", "update"), orderController.updateOrderStatusController);

module.exports = router;
