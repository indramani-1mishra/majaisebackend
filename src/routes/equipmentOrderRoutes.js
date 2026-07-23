const express = require("express");
const router = express.Router();
const equipmentOrderController = require("../controllers/equipmentOrderController");
const { authMiddleware, isPermission, clientAuthMiddleware } = require("../middleware/authmiddleware");

// User routes (Client Auth required)
router.post("/book", clientAuthMiddleware, equipmentOrderController.createOrderController);
router.get("/my-orders", clientAuthMiddleware, equipmentOrderController.getUserOrdersController);

// Admin routes (Admin Auth required)
router.get("/all", authMiddleware, isPermission("order", "view"), equipmentOrderController.getAllOrdersController);
router.get("/get/:id", authMiddleware, isPermission("order", "view"), equipmentOrderController.getOrderByIdController);
router.patch("/status/:id", authMiddleware, isPermission("order", "update"), equipmentOrderController.updateOrderStatusController);

module.exports = router;
