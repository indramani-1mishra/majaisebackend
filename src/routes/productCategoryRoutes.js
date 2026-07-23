const express = require("express");
const upload = require("../middleware/multer");
const { authMiddleware, isPermission } = require("../middleware/authmiddleware");
const {
    createCategoryController,
    getAllCategoriesController,
    updateCategoryController,
    deleteCategoryController
} = require("../controllers/productCategoryController");

const router = express.Router();

// Public Route
router.get("/all", getAllCategoriesController);

// Admin Routes
router.post("/create", authMiddleware, isPermission("product", "create"), upload.single("image"), createCategoryController);
router.patch("/update/:id", authMiddleware, isPermission("product", "update"), upload.single("image"), updateCategoryController);
router.delete("/delete/:id", authMiddleware, isPermission("product", "delete"), deleteCategoryController);

module.exports = router;
