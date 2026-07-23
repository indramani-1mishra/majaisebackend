const express = require("express");
const { clientAuthMiddleware, authMiddleware, isPermission } = require("../middleware/authmiddleware");
const {
    createDirectBuyOrderController,
    getUserOrdersController,
    getAllOrdersController,
    updateOrderStatusController
} = require("../controllers/productOrderController");

const router = express.Router();

// User Routes
router.post("/direct-buy", clientAuthMiddleware, createDirectBuyOrderController);
router.get("/my-orders", clientAuthMiddleware, getUserOrdersController);

// Admin Routes
router.get("/all", authMiddleware, isPermission("order", "view"), getAllOrdersController);
router.patch("/status/:id", authMiddleware, isPermission("order", "update"), updateOrderStatusController);

module.exports = router;
