const mongoose = require("mongoose");
const Service = require("../modals/serviceModel");
const Skill = require("../modals/skillModel");
require("../modals/ServiceSubCategoryModal");
require("../modals/ServiceCategory");

/**
 * Returns the relevant skills for a given service according to its category/plan.
 * Rules:
 *  - "one time" services -> showSkills: false, skills: []
 *  - Nurse services      -> showSkills: true, category: "NURSE", skills: [NURSE skills]
 *  - GDA Advance         -> showSkills: true, category: "GDA ADVANCE", skills: [GDA ADVANCE skills]
 *  - GDA Basic           -> showSkills: true, category: "GDA BASIC", skills: [GDA BASIC skills]
 *
 * @param {String|ObjectId} serviceId - Service ID
 * @param {String} [plan] - Optional plan override ("basic" or "advance")
 */
const getSkillsForService = async (serviceId, plan = null) => {
    if (!serviceId) {
        throw new Error("Service ID is required");
    }

    const service = await Service.findById(serviceId)
        .populate({
            path: "subCategory",
            select: "name category",
            populate: { path: "category", select: "name" }
        })
        .lean();

    if (!service) {
        throw new Error("Service not found");
    }

    const serviceType = (service.serviceType || "").toLowerCase().trim();
    const serviceName = (service.name || "").toLowerCase().trim();
    const subCatName = (service.subCategory?.name || "").toLowerCase().trim();
    const catName = (service.subCategory?.category?.name || "").toLowerCase().trim();
    const selectedPlan = (plan || "").toLowerCase().trim();

    // 1. One Time Services: Skills must NOT be shown
    if (serviceType === "one time") {
        return {
            serviceId: service._id,
            serviceName: service.name,
            serviceType: service.serviceType,
            showSkills: false,
            skillCategory: null,
            message: "Skills are not applicable for one-time services",
            skills: []
        };
    }

    // 2. Nurse Services
    if (catName.includes("nurse") || serviceName.includes("nurse")) {
        const nurseSkills = await Skill.find({ category: "NURSE", isActive: true })
            .select("_id name category")
            .sort({ name: 1 })
            .lean();

        return {
            serviceId: service._id,
            serviceName: service.name,
            serviceType: service.serviceType,
            showSkills: true,
            skillCategory: "NURSE",
            skills: nurseSkills
        };
    }

    // 3. GDA Advance Services
    const isAdvance =
        selectedPlan === "advance" ||
        subCatName.includes("advance") ||
        serviceName.includes("advance");

    if (isAdvance) {
        const advanceSkills = await Skill.find({ category: "GDA ADVANCE", isActive: true })
            .select("_id name category")
            .sort({ name: 1 })
            .lean();

        return {
            serviceId: service._id,
            serviceName: service.name,
            serviceType: service.serviceType,
            showSkills: true,
            skillCategory: "GDA ADVANCE",
            skills: advanceSkills
        };
    }

    // 4. GDA Basic Services (Default for GDA / attendants / caregivers)
    const basicSkills = await Skill.find({ category: "GDA BASIC", isActive: true })
        .select("_id name category")
        .sort({ name: 1 })
        .lean();

    return {
        serviceId: service._id,
        serviceName: service.name,
        serviceType: service.serviceType,
        showSkills: true,
        skillCategory: "GDA BASIC",
        skills: basicSkills
    };
};

/**
 * Normalizes user-submitted skills into both ObjectId array (skills) and String names (requestedSkills).
 * Accepts array of ObjectIds, skill names, or objects.
 */
const normalizeBookingSkills = async (rawSkillsInput) => {
    if (!rawSkillsInput) {
        return { skills: [], requestedSkills: [] };
    }

    let inputArr = [];
    if (Array.isArray(rawSkillsInput)) {
        inputArr = rawSkillsInput;
    } else if (typeof rawSkillsInput === "string") {
        try {
            const parsed = JSON.parse(rawSkillsInput);
            inputArr = Array.isArray(parsed) ? parsed : [rawSkillsInput];
        } catch (e) {
            inputArr = rawSkillsInput.split(",").map(s => s.trim()).filter(Boolean);
        }
    } else {
        inputArr = [rawSkillsInput];
    }

    const objectIds = [];
    const names = [];

    for (const item of inputArr) {
        if (!item) continue;
        const val = typeof item === "object" && item._id ? item._id.toString() : (typeof item === "object" && item.name ? item.name : item.toString().trim());

        if (mongoose.isValidObjectId(val)) {
            objectIds.push(new mongoose.Types.ObjectId(val));
        } else {
            names.push(val);
        }
    }

    // Resolve missing names from ObjectIds
    if (objectIds.length > 0) {
        const foundByIds = await Skill.find({ _id: { $in: objectIds } }).select("_id name").lean();
        foundByIds.forEach(s => {
            if (!names.includes(s.name)) {
                names.push(s.name);
            }
        });
    }

    // Resolve missing ObjectIds from names
    if (names.length > 0) {
        const foundByNames = await Skill.find({ name: { $in: names } }).select("_id name").lean();
        foundByNames.forEach(s => {
            if (!objectIds.some(id => id.equals(s._id))) {
                objectIds.push(s._id);
            }
        });
    }

    return {
        skills: objectIds,
        requestedSkills: names
    };
};

module.exports = {
    getSkillsForService,
    normalizeBookingSkills
};
