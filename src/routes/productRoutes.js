const express = require("express");
const upload = require("../middleware/multer");
const { authMiddleware, isPermission, } = require("../middleware/authmiddleware");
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
router.get("/all", authMiddleware, getAllProductsController);
router.get("/by-subcategory/:subCategoryId", authMiddleware, getProductsBySubCategoryController);
router.get("/:id", authMiddleware, getProductByIdController);

// Admin Routes
router.post("/create", authMiddleware, upload.array("image", 5), createProductController);
router.patch("/update/:id", authMiddleware, upload.array("image", 5), updateProductController);
router.delete("/delete/:id", authMiddleware, deleteProductController);

module.exports = router;
