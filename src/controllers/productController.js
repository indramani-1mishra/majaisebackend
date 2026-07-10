const productService = require("../services/productService");

const createProductController = async (req, res) => {
    try {
        if (req.body.variants) {
            if (typeof req.body.variants === 'string') {
                try {
                    req.body.variants = JSON.parse(req.body.variants);
                } catch (e) {
                    return res.status(400).json({ success: false, message: "Invalid variants JSON format" });
                }
            }
        }

        const { subCategoryId, name } = req.body;

        if (!subCategoryId || !name) {
            return res.status(400).json({ success: false, message: "subCategoryId and name are required" });
        }

        // Multer upload.array stores files in req.files
        const files = req.files || [];
        if (files.length === 0) {
            return res.status(400).json({ success: false, message: "At least one image is required" });
        }

        const images = files.map(file => file.location || file.path);

        const product = await productService.createProduct({
            ...req.body,
            image: images
        });

        res.status(201).json({ success: true, message: "Product created", data: product });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

const getAllProductsController = async (req, res) => {
    try {
        const products = await productService.getAllProducts(req.query);
        res.status(200).json({ success: true, data: products });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const getProductsBySubCategoryController = async (req, res) => {
    try {
        const { subCategoryId } = req.params;
        const products = await productService.getProductsBySubCategory(subCategoryId, req.query);
        res.status(200).json({ success: true, data: products });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const getProductByIdController = async (req, res) => {
    try {
        const { id } = req.params;
        const product = await productService.getProductById(id);
        if (!product) return res.status(404).json({ success: false, message: "Product not found" });
        res.status(200).json({ success: true, data: product });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

const updateProductController = async (req, res) => {
    try {
        const { id } = req.params;
        const updateData = { ...req.body };

        if (updateData.variants) {
            if (typeof updateData.variants === 'string') {
                try {
                    updateData.variants = JSON.parse(updateData.variants);
                } catch (e) {
                    return res.status(400).json({ success: false, message: "Invalid variants JSON format" });
                }
            }
        }

        // Parse existing images
        let existing = updateData.existingImages || updateData['existingImages[]'] || [];
        if (typeof existing === 'string') {
            existing = [existing];
        } else if (!Array.isArray(existing)) {
            existing = [];
        }

        // Clean up from updateData to prevent Joi validation errors
        delete updateData.existingImages;
        delete updateData['existingImages[]'];

        // Get new uploaded images
        const newImages = (req.files || []).map(file => file.location || file.path);

        // If the user changed the images (by uploading new ones or sending existing ones), update the image list
        const hasExisting = 'existingImages' in req.body || 'existingImages[]' in req.body;
        const hasNew = req.files && req.files.length > 0;

        if (hasExisting || hasNew) {
            updateData.image = [...existing, ...newImages];
        }

        const updatedProduct = await productService.updateProduct(id, updateData);
        if (!updatedProduct) return res.status(404).json({ success: false, message: "Product not found" });

        res.status(200).json({ success: true, message: "Product updated", data: updatedProduct });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

const deleteProductController = async (req, res) => {
    try {
        const { id } = req.params;
        const deleted = await productService.deleteProduct(id);
        if (!deleted) return res.status(404).json({ success: false, message: "Product not found" });

        res.status(200).json({ success: true, message: "Product deleted" });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

module.exports = {
    createProductController,
    getAllProductsController,
    getProductsBySubCategoryController,
    getProductByIdController,
    updateProductController,
    deleteProductController
};
