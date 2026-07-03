const Joi = require("joi");

const createSkillSchema = Joi.object({
    name: Joi.string().trim().required(),
    category: Joi.string().valid("GDA", "NURSE", "OTHERS").required(),
    isActive: Joi.boolean().optional()
});

const updateSkillSchema = Joi.object({
    name: Joi.string().trim().optional(),
    category: Joi.string().valid("GDA", "NURSE", "OTHERS").optional(),
    isActive: Joi.boolean().optional()
});

module.exports = {
    createSkillSchema,
    updateSkillSchema
};
