const productRepo = require("../repository/productrepo");
const AppError = require("../utils/AppError");
const { createProductSchema, updateProductSchema } = require("../validations/productValidation");

const createProduct = async (data) => {
    // Map legacy 'price' to 'basePrice' if only 'price' is supplied
    if (data.price !== undefined && data.basePrice === undefined) {
        data.basePrice = data.price;
    }

    const { error, value } = createProductSchema.validate(data);
    if (error) {
        throw new AppError(error.details[0].message, 400);
    }

    // Ensure image is converted to an array of strings as required by the schema
    if (value.image && !Array.isArray(value.image)) {
        value.image = [value.image];
    }

    return await productRepo.createProduct(value);
};

const getAllProducts = async (options) => {
    return await productRepo.getAllProducts(options);
};

const getProductsBySubCategory = async (subCategoryId, options) => {
    if (!subCategoryId) {
        throw new AppError("subCategoryId is required", 400);
    }
    return await productRepo.getProductsBySubCategory(subCategoryId, options);
};

const getProductById = async (id) => {
    if (!id) {
        throw new AppError("Product ID is required", 400);
    }
    const product = await productRepo.getProductById(id);
    if (!product) {
        throw new AppError("Product not found", 404);
    }
    return product;
};

const updateProduct = async (id, data) => {
    if (!id) {
        throw new AppError("Product ID is required", 400);
    }

    // Map legacy 'price' to 'basePrice' if only 'price' is supplied
    if (data.price !== undefined && data.basePrice === undefined) {
        data.basePrice = data.price;
    }

    const { error, value } = updateProductSchema.validate(data);
    if (error) {
        throw new AppError(error.details[0].message, 400);
    }

    // Ensure image is converted to an array of strings as required by the schema
    if (value.image && !Array.isArray(value.image)) {
        value.image = [value.image];
    }

    const product = await productRepo.updateProduct(id, value);
    if (!product) {
        throw new AppError("Product not found", 404);
    }
    return product;
};

const deleteProduct = async (id) => {
    if (!id) {
        throw new AppError("Product ID is required", 400);
    }
    const product = await productRepo.deleteProduct(id);
    if (!product) {
        throw new AppError("Product not found", 404);
    }
    return product;
};

module.exports = {
    createProduct,
    getAllProducts,
    getProductsBySubCategory,
    getProductById,
    updateProduct,
    deleteProduct
};
