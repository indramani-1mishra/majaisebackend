const Skill = require("../modals/skillModel");

const createSkill = async (data) => {
    const skill = new Skill(data);
    return await skill.save();
};

const findSkillById = async (id) => {
    return await Skill.findById(id);
};

const updateSkill = async (id, data) => {
    return await Skill.findByIdAndUpdate(
        id,
        { $set: data },
        { returnDocument: "after", runValidators: true }
    );
};

const deleteSkill = async (id) => {
    return await Skill.findByIdAndDelete(id);
};

const getAllSkills = async (filter = {}) => {
    return await Skill.find(filter).sort({ name: 1 });
};

module.exports = {
    createSkill,
    findSkillById,
    updateSkill,
    deleteSkill,
    getAllSkills
};
