const Joi = require("joi");

const variantSchema = Joi.object({
    name: Joi.string().trim().required().messages({
        "any.required": "Variant name is required"
    }),
    Price: Joi.number().min(0).required().messages({
        "number.min": "Variant Price cannot be negative",
        "any.required": "Variant Price is required"
    }),
    discountPrice: Joi.number().min(0).optional(),
    discount: Joi.number().min(0).max(100).optional().default(0),
    availableQuantity: Joi.number().integer().min(0).optional().default(0)
});

const createProductSchema = Joi.object({
    subCategoryId: Joi.string().hex().length(24).required().messages({
        "string.hex": "subCategoryId must be a valid MongoDB ObjectId",
        "string.length": "subCategoryId must be a valid MongoDB ObjectId",
        "any.required": "subCategoryId is required"
    }),
    name: Joi.string().trim().required().messages({
        "any.required": "Product name is required"
    }),
    variantType: Joi.string().valid('size', 'color', 'pack', 'weight', 'voloume').optional().allow(null, ""),
    variants: Joi.array().items(variantSchema).optional(),

    // Legacy support fields made optional
    description: Joi.string().trim().optional().allow(""),
    discount: Joi.number().min(0).max(100).optional().default(0),
    discountPrice: Joi.number().min(0).optional().default(0),
    availableQuantity: Joi.number().integer().min(0).optional().default(0),

    howtouse: Joi.string().trim().optional().allow(""),
    image: Joi.alternatives().try(
        Joi.array().items(Joi.alternatives().try(
            Joi.string().trim(),
            Joi.object({
                url: Joi.string().trim().required(),
                index: Joi.number().integer().min(0).default(0)
            })
        )),
        Joi.string().trim(),
        Joi.object({
            url: Joi.string().trim().required(),
            index: Joi.number().integer().min(0).default(0)
        })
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
    variantType: Joi.string().valid('size', 'color', 'pack', 'weight', 'voloume').optional().allow(null, ""),
    variants: Joi.array().items(variantSchema).optional(),

    // Legacy support fields
    description: Joi.string().trim().optional().allow(""),
    discount: Joi.number().min(0).max(100).optional(),
    discountPrice: Joi.number().min(0).optional(),
    availableQuantity: Joi.number().integer().min(0).optional(),

    howtouse: Joi.string().trim().optional().allow(""),
    image: Joi.alternatives().try(
        Joi.array().items(Joi.alternatives().try(
            Joi.string().trim(),
            Joi.object({
                url: Joi.string().trim().required(),
                index: Joi.number().integer().min(0).default(0)
            })
        )),
        Joi.string().trim(),
        Joi.object({
            url: Joi.string().trim().required(),
            index: Joi.number().integer().min(0).default(0)
        })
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
