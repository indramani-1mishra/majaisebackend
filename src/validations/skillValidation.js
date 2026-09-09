const Joi = require("joi");
const validCategories = ["GDA BASIC", "GDA ADVANCE", "GDA", "NURSE", "OTHERS"];

const VALID_SKILL_CATEGORIES = ["GDA BASIC", "GDA ADVANCE", "NURSE", "OTHERS"];

const createSkillSchema = Joi.object({
    name: Joi.string().trim().required(),
<<<<<<< HEAD
    category: Joi.string().valid(...validCategories).required(),
=======
    category: Joi.string().valid(...VALID_SKILL_CATEGORIES).required(),
>>>>>>> d0a614d648637c5e597c6a976086e6f3a148ec13
    isActive: Joi.boolean().optional()
});

const updateSkillSchema = Joi.object({
    name: Joi.string().trim().optional(),
<<<<<<< HEAD
    category: Joi.string().valid(...validCategories).optional(),
=======
    category: Joi.string().valid(...VALID_SKILL_CATEGORIES).optional(),
>>>>>>> d0a614d648637c5e597c6a976086e6f3a148ec13
    isActive: Joi.boolean().optional()
});

module.exports = {
    createSkillSchema,
    updateSkillSchema,
    VALID_SKILL_CATEGORIES
};
