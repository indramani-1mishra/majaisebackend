const express = require("express");
const router = express.Router();
const equipmentCategoryController = require("../controllers/equipmentCategoryController");
const { authMiddleware, isPermission } = require("../middleware/authmiddleware");

// Admin routes
router.post("/create", authMiddleware, isPermission("equipment", "create"), equipmentCategoryController.uploadImages, equipmentCategoryController.createEquipmentCategoryController);
router.patch("/update/:id", authMiddleware, isPermission("equipment", "update"), equipmentCategoryController.uploadImages, equipmentCategoryController.updateEquipmentCategoryController);
router.delete("/delete/:id", authMiddleware, isPermission("equipment", "delete"), equipmentCategoryController.deleteEquipmentCategoryController);

// Public routes
router.get("/getall", equipmentCategoryController.getAllEquipmentCategoriesController);

module.exports = router;
