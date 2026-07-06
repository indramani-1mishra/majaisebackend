const Joi = require("joi");

const createProductSchema = Joi.object({
    subCategoryId: Joi.string().hex().length(24).required().messages({
        "string.hex": "subCategoryId must be a valid MongoDB ObjectId",
        "string.length": "subCategoryId must be a valid MongoDB ObjectId",
        "any.required": "subCategoryId is required"
    }),
    name: Joi.string().trim().required().messages({
        "any.required": "Product name is required"
    }),
    description: Joi.string().trim().optional().allow(""),
    basePrice: Joi.number().min(0).required().messages({
        "number.min": "basePrice cannot be negative",
        "any.required": "basePrice is required"
    }),
    price: Joi.number().min(0).optional(), // temporary fallback support
    discount: Joi.number().min(0).max(100).optional().default(0),
    discountPrice: Joi.number().min(0).optional().default(0),
    size: Joi.string().trim().optional().allow(""),
    howtouse: Joi.string().trim().optional().allow(""),
    availableQuantity: Joi.number().integer().min(0).optional().default(0),
    image: Joi.alternatives().try(
        Joi.array().items(Joi.string().trim()),
        Joi.string().trim()
    ).optional(),
    existingImages: Joi.alternatives().try(
        Joi.array().items(Joi.string().trim()),
        Joi.string().trim()
    ).optional(),
    "existingImages[]": Joi.alternatives().try(
        Joi.array().items(Joi.string().trim()),
        Joi.string().trim()
    ).optional(),
    isBestSeller: Joi.boolean().optional().default(false),
    isNewArrival: Joi.boolean().optional().default(false),
    isFeatured: Joi.boolean().optional().default(false),
    rating: Joi.number().min(0).max(5).optional().default(0),
    reviewCount: Joi.number().integer().min(0).optional().default(0)
});

const updateProductSchema = Joi.object({
    subCategoryId: Joi.string().hex().length(24).optional(),
    name: Joi.string().trim().optional(),
    description: Joi.string().trim().optional().allow(""),
    basePrice: Joi.number().min(0).optional(),
    price: Joi.number().min(0).optional(), // temporary fallback support
    discount: Joi.number().min(0).max(100).optional(),
    discountPrice: Joi.number().min(0).optional(),
    size: Joi.string().trim().optional().allow(""),
    howtouse: Joi.string().trim().optional().allow(""),
    availableQuantity: Joi.number().integer().min(0).optional(),
    image: Joi.alternatives().try(
        Joi.array().items(Joi.string().trim()),
        Joi.string().trim()
    ).optional(),
    existingImages: Joi.alternatives().try(
        Joi.array().items(Joi.string().trim()),
        Joi.string().trim()
    ).optional(),
    "existingImages[]": Joi.alternatives().try(
        Joi.array().items(Joi.string().trim()),
        Joi.string().trim()
    ).optional(),
    isBestSeller: Joi.boolean().optional(),
    isNewArrival: Joi.boolean().optional(),
    isFeatured: Joi.boolean().optional(),
    rating: Joi.number().min(0).max(5).optional(),
    reviewCount: Joi.number().integer().min(0).optional()
});

module.exports = {
    createProductSchema,
    updateProductSchema
};
