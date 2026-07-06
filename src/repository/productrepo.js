const Product = require("../modals/Product");

const createProduct = async (data) => {
    return await Product.create(data);
};

/**
 * Get all products with optional pagination, searching, and sorting
 * @param {Object} [options={}] - Query options
 * @param {number} [options.page] - Page number (defaults to no pagination if omitted)
 * @param {number} [options.limit] - Limit per page
 * @param {string} [options.search] - Search string for product name
 * @param {string} [options.sortBy="createdAt"] - Field to sort by
 * @param {number} [options.sortOrder=-1] - Sort order (1 for ASC, -1 for DESC)
 */
const getAllProducts = async (options = {}) => {
    const { page, limit, search, sortBy = "createdAt", sortOrder = -1 } = options;

    const filter = {};
    if (search) {
        filter.name = { $regex: search, $options: "i" };
    }

    let query = Product.find(filter).populate({
        path: "subCategoryId",
        populate: { path: "categoryId" }
    });

    // Dynamic sort
    const sort = { [sortBy]: parseInt(sortOrder) };
    query = query.sort(sort);

    // Apply pagination only if page and limit are specified
    if (page && limit) {
        const skip = (parseInt(page) - 1) * parseInt(limit);
        query = query.skip(skip).limit(parseInt(limit));
    }

    return await query;
};

/**
 * Get products by sub-category with optional pagination
 * @param {string} subCategoryId - Sub-category ID
 * @param {Object} [options={}] - Query options
 * @param {number} [options.page] - Page number
 * @param {number} [options.limit] - Limit per page
 * @param {string} [options.sortBy="createdAt"] - Field to sort by
 * @param {number} [options.sortOrder=-1] - Sort order
 */
const getProductsBySubCategory = async (subCategoryId, options = {}) => {
    const { page, limit, sortBy = "createdAt", sortOrder = -1 } = options;

    let query = Product.find({ subCategoryId });

    const sort = { [sortBy]: parseInt(sortOrder) };
    query = query.sort(sort);

    if (page && limit) {
        const skip = (parseInt(page) - 1) * parseInt(limit);
        query = query.skip(skip).limit(parseInt(limit));
    }

    return await query;
};

const getProductById = async (id) => {
    return await Product.findById(id).populate({
        path: "subCategoryId",
        populate: { path: "categoryId" }
    });
};

const updateProduct = async (id, data) => {
    return await Product.findByIdAndUpdate(id, data, {
        returnDocument: 'after',
    });
};

const deleteProduct = async (id) => {
    return await Product.findByIdAndDelete(id);
};

module.exports = {
    createProduct,
    getAllProducts,
    getProductsBySubCategory,
    getProductById,
    updateProduct,
    deleteProduct
};
