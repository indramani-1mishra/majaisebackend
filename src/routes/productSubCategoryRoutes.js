const express = require("express");
const upload = require("../middleware/multer");
const { authMiddleware, isPermission } = require("../middleware/authmiddleware");
const {
    createSubCategoryController,
    getAllSubCategoriesController,
    getSubCategoriesByCategoryController,
    updateSubCategoryController,
    deleteSubCategoryController
} = require("../controllers/productSubCategoryController");

const router = express.Router();

// Public Routes
router.get("/all", getAllSubCategoriesController);
router.get("/by-category/:categoryId", getSubCategoriesByCategoryController);

// Admin Routes
router.post("/create", authMiddleware, isPermission("product", "create"), upload.single("image"), createSubCategoryController);
router.patch("/update/:id", authMiddleware, isPermission("product", "update"), upload.single("image"), updateSubCategoryController);
router.delete("/delete/:id", authMiddleware, isPermission("product", "delete"), deleteSubCategoryController);

module.exports = router;
