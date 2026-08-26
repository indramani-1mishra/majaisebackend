const express = require("express");
const router = express.Router();
const equipmentController = require("../controllers/equipmentController");
const { authMiddleware, isPermission } = require("../middleware/authmiddleware");

// Admin Routes
router.post("/create", authMiddleware, isPermission("equipment", "create"), equipmentController.uploadImages, equipmentController.createEquipmentController);
router.patch("/update/:id", authMiddleware, isPermission("equipment", "update"), equipmentController.uploadImages, equipmentController.updateEquipmentController);
router.delete("/delete/:id", authMiddleware, isPermission("equipment", "delete"), equipmentController.deleteEquipmentController);

// Public Routes
router.get("/getall", equipmentController.getAllEquipmentsController);
router.get("/get/:id", equipmentController.getEquipmentByIdController);
router.get("/getbycategory/:categoryId", equipmentController.getEquipmentsByCategoryController);
router.get("/getbymode/:mode", equipmentController.findEquipmentByTheirModeController);

module.exports = router;
