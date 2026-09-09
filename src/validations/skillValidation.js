const Joi = require("joi");
const validCategories = ["GDA BASIC", "GDA ADVANCE", "GDA", "NURSE", "OTHERS"];

const createSkillSchema = Joi.object({
    name: Joi.string().trim().required(),
    category: Joi.string().valid(...validCategories).required(),
    isActive: Joi.boolean().optional()
});

const updateSkillSchema = Joi.object({
    name: Joi.string().trim().optional(),
    category: Joi.string().valid(...validCategories).optional(),
    isActive: Joi.boolean().optional()
});

module.exports = {
    createSkillSchema,
    updateSkillSchema
};
