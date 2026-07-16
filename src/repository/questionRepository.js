const Question = require("../modals/questionModel");

const createQuestion = async (data) => {
    const question = new Question(data);
    return await question.save();
};

const findQuestionsByServiceId = async (serviceId) => {
    return await Question.find({ serviceId, isActive: true });
};

const findQuestionById = async (id) => {
    return await Question.findById(id);
};

const updateQuestion = async (id, data) => {
    return await Question.findByIdAndUpdate(
        id,
        { $set: data },
        { returnDocument: 'after', runValidators: true }
    );
};

const deleteQuestion = async (id) => {
    return await Question.findByIdAndDelete(id);
};

const findQuestionsBySkillId = async (skillId) => {
    return await Question.find({ skillId, isActive: true });
};

const getAllQuestions = async (filter = {}, options = {}) => {
    const { page, limit } = options;
    if (page && limit) {
        const skip = (page - 1) * limit;
        const data = await Question.find(filter)
            .populate("skillId", "name")
            .skip(skip)
            .limit(limit);
        const total = await Question.countDocuments(filter);
        return {
            questions: data,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit)
        };
    }
    const data = await Question.find(filter).populate("skillId", "name");
    return {
        questions: data,
        total: data.length,
        page: 1,
        limit: data.length,
        totalPages: 1
    };
};

module.exports = {
    createQuestion,
    findQuestionsByServiceId,
    findQuestionsBySkillId,
    findQuestionById,
    updateQuestion,
    deleteQuestion,
    getAllQuestions
};
