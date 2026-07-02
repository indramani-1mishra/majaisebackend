const skillRepository = require("../repository/skillRepository");
const AppError = require("../utils/AppError");
const { createSkillSchema, updateSkillSchema } = require("../validations/skillValidation");

const createSkill = async (data) => {
    const { error, value } = createSkillSchema.validate(data);
    if (error) {
        throw new AppError(error.details[0].message, 400);
    }
    return await skillRepository.createSkill(value);
};

const updateSkill = async (id, data) => {
    if (!id) {
        throw new AppError("Skill ID is required", 400);
    }
    const { error, value } = updateSkillSchema.validate(data);
    if (error) {
        throw new AppError(error.details[0].message, 400);
    }
    const skill = await skillRepository.updateSkill(id, value);
    if (!skill) {
        throw new AppError("Skill not found", 404);
    }
    return skill;
};

const deleteSkill = async (id) => {
    if (!id) {
        throw new AppError("Skill ID is required", 400);
    }
    const skill = await skillRepository.deleteSkill(id);
    if (!skill) {
        throw new AppError("Skill not found", 404);
    }
    return skill;
};

const getSkillById = async (id) => {
    if (!id) {
        throw new AppError("Skill ID is required", 400);
    }
    const skill = await skillRepository.findSkillById(id);
    if (!skill) {
        throw new AppError("Skill not found", 404);
    }
    return skill;
};

const getAllSkills = async (filter) => {
    return await skillRepository.getAllSkills(filter);
};

module.exports = {
    createSkill,
    updateSkill,
    deleteSkill,
    getSkillById,
    getAllSkills
};
