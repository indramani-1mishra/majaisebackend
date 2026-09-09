const skillService = require("../services/skillService");

const createSkillController = async (req, res) => {
    try {
        const skill = await skillService.createSkill(req.body);
        return res.status(201).json({
            success: true,
            message: "Skill created successfully",
            data: skill
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const getSkillCategoriesController = async (req, res) => {
    try {
        const categories = ["GDA BASIC", "GDA ADVANCE", "NURSE", "OTHERS"];
        return res.status(200).json({
            success: true,
            data: categories
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getSkillsController = async (req, res) => {
    try {
        const filter = {};
        if (req.query.category) {
            const cat = req.query.category.trim();
            // Backward compatibility: If "GDA" is requested, return both GDA BASIC and GDA ADVANCE
            if (cat.toUpperCase() === "GDA") {
                filter.category = { $in: ["GDA BASIC", "GDA ADVANCE"] };
            } else {
                filter.category = new RegExp(`^${cat}$`, "i");
            }
        }
        if (req.query.isActive !== undefined) {
            filter.isActive = req.query.isActive === "true";
        }
        const skills = await skillService.getAllSkills(filter);
        return res.status(200).json({
            success: true,
            data: skills
        });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const getSkillByIdController = async (req, res) => {
    try {
        const { id } = req.params;
        const skill = await skillService.getSkillById(id);
        return res.status(200).json({
            success: true,
            data: skill
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const updateSkillController = async (req, res) => {
    try {
        const { id } = req.params;
        const skill = await skillService.updateSkill(id, req.body);
        return res.status(200).json({
            success: true,
            message: "Skill updated successfully",
            data: skill
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const deleteSkillController = async (req, res) => {
    try {
        const { id } = req.params;
        await skillService.deleteSkill(id);
        return res.status(200).json({
            success: true,
            message: "Skill deleted successfully"
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

<<<<<<< HEAD
const getSkillCategoriesController = async (req, res) => {
    try {
        const categories = ["GDA BASIC", "GDA ADVANCE", "NURSE", "OTHERS"];
        return res.status(200).json({
            success: true,
            data: categories
        });
    } catch (error) {
        return res.status(500).json({
=======
const getSkillsForServiceController = async (req, res) => {
    try {
        const { getSkillsForService } = require("../utils/serviceSkillsHelper");
        const serviceId = req.params.serviceId || req.params.id || req.query.serviceId;
        const plan = req.query.plan;

        if (!serviceId) {
            return res.status(400).json({
                success: false,
                message: "serviceId is required as a route parameter or query parameter"
            });
        }

        const data = await getSkillsForService(serviceId, plan);
        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        const statusCode = error.message === "Service not found" ? 404 : 500;
        return res.status(statusCode).json({
>>>>>>> d0a614d648637c5e597c6a976086e6f3a148ec13
            success: false,
            message: error.message
        });
    }
};

module.exports = {
    createSkillController,
    getSkillsController,
    getSkillCategoriesController,
    getSkillByIdController,
    updateSkillController,
    deleteSkillController,
    getSkillCategoriesController,
    getSkillsForServiceController
};
