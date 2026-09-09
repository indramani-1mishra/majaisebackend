const Joi = require("joi");
const VALID_SKILL_CATEGORIES = ["GDA BASIC", "GDA ADVANCE", "GDA", "NURSE", "OTHERS"];

const createSkillSchema = Joi.object({
    name: Joi.string().trim().required(),
    category: Joi.string().valid(...VALID_SKILL_CATEGORIES).required(),
    isActive: Joi.boolean().optional()
});

const updateSkillSchema = Joi.object({
    name: Joi.string().trim().optional(),
    category: Joi.string().valid(...VALID_SKILL_CATEGORIES).optional(),
    isActive: Joi.boolean().optional()
});

module.exports = {
    createSkillSchema,
    updateSkillSchema,
    VALID_SKILL_CATEGORIES
};
