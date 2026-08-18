const express = require("express");
const upload = require("../middleware/multer");
const { authMiddleware, isPermission, allowAnyAuth, optionalClientAuthMiddleware } = require("../middleware/authmiddleware");
const mongoose = require("mongoose");
const {
    createProductController,
    getAllProductsController,
    getProductsBySubCategoryController,
    getProductByIdController,
    updateProductController,
    deleteProductController
} = require("../controllers/productController");

const router = express.Router();

// Public Routes
router.get("/all", optionalClientAuthMiddleware, getAllProductsController);
router.get("/by-subcategory/:subCategoryId", optionalClientAuthMiddleware, getProductsBySubCategoryController);
router.get("/:id", optionalClientAuthMiddleware, getProductByIdController);

// Admin Routes
router.post("/create", authMiddleware, upload.any(), createProductController);
router.patch("/update/:id", authMiddleware, upload.any(), updateProductController);
router.delete("/delete/:id", authMiddleware, deleteProductController);

module.exports = router;

