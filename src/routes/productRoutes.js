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

// Temporary debug route to inspect production database documents and schema
router.get("/debug-db", async (req, res) => {
    try {
        const db = mongoose.connection.db;
        const rawProducts = await db.collection('products').find({}).limit(5).toArray();
        const ProductModel = mongoose.model('Product');
        const mongooseProducts = await ProductModel.find({}).limit(5);

        res.status(200).json({
            success: true,
            schemaType: ProductModel.schema.path('image').constructor.name,
            rawProducts: rawProducts.map(p => ({
                id: p._id,
                name: p.name,
                imageValue: p.image,
                imageType: typeof p.image,
                isArray: Array.isArray(p.image)
            })),
            mongooseProducts: mongooseProducts.map(p => ({
                id: p._id,
                name: p.name,
                imageValue: p.image,
                imageJSON: JSON.stringify(p.image)
            }))
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Public Routes
router.get("/all", optionalClientAuthMiddleware, getAllProductsController);
router.get("/by-subcategory/:subCategoryId", optionalClientAuthMiddleware, getProductsBySubCategoryController);
router.get("/:id", optionalClientAuthMiddleware, getProductByIdController);

// Admin Routes
router.post("/create", authMiddleware, upload.any(), createProductController);
router.patch("/update/:id", authMiddleware, upload.any(), updateProductController);
router.delete("/delete/:id", authMiddleware, deleteProductController);

module.exports = router;

