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

    // Check if skillCategory is explicitly set on service
    let directSkillCategory = service.skillCategory;
    let resolvedCategory = null;

    if (directSkillCategory) {
        if (typeof directSkillCategory === "object" && directSkillCategory._id) {
            resolvedCategory = directSkillCategory.name || directSkillCategory.categoryName || "";
        } else if (typeof directSkillCategory === "string") {
            resolvedCategory = directSkillCategory;
        } else if (mongoose.isValidObjectId(directSkillCategory)) {
            try {
                const ServiceCategory = mongoose.model("ServiceCategory");
                const foundCat = await ServiceCategory.findById(directSkillCategory).select("name").lean();
                if (foundCat?.name) {
                    resolvedCategory = foundCat.name;
                }
            } catch (e) {}
        }
    }

    const resolvedCatLower = (resolvedCategory || "").toLowerCase().trim();

    // 1. One Time Services: Skills must NOT be shown
    if (serviceType === "one time") {
        return {
            serviceId: service._id,
            serviceName: service.name,
            serviceType: service.serviceType,
            showSkills: false,
            skillCategory: null,
            message: "Skills are not applicable for one-time services",
            skills: [],
            availableSkills: []
        };
    }

    // 2. Nurse Services
    if (
        resolvedCatLower.includes("nurse") ||
        catName.includes("nurse") ||
        serviceName.includes("nurse")
    ) {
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
            skills: nurseSkills,
            availableSkills: nurseSkills
        };
    }

    // 3. GDA Advance Services
    const isAdvance =
        selectedPlan === "advance" ||
        resolvedCatLower.includes("advance") ||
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
            skills: advanceSkills,
            availableSkills: advanceSkills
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
        skills: basicSkills,
        availableSkills: basicSkills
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
    const pushItem = (val) => {
        if (val === null || val === undefined) return;
        if (typeof val === "string") {
            const trimmed = val.trim();
            if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
                try {
                    const parsed = JSON.parse(trimmed);
                    if (Array.isArray(parsed)) {
                        parsed.forEach(pushItem);
                        return;
                    }
                } catch (e) {}
            }
            if (trimmed.includes(",")) {
                trimmed.split(",").map(s => s.trim()).filter(Boolean).forEach(s => inputArr.push(s));
                return;
            }
            if (trimmed) inputArr.push(trimmed);
        } else if (Array.isArray(val)) {
            val.forEach(pushItem);
        } else {
            inputArr.push(val);
        }
    };
    pushItem(rawSkillsInput);

    const objectIds = [];
    const names = [];

    for (const item of inputArr) {
        if (!item) continue;
        let val = "";
        let itemName = "";
        if (typeof item === "object") {
            if (item._id) val = item._id.toString();
            if (item.name) itemName = item.name.toString().trim();
            if (!val && itemName) val = itemName;
        } else {
            val = item.toString().trim();
        }

        if (mongoose.isValidObjectId(val)) {
            const objId = new mongoose.Types.ObjectId(val);
            if (!objectIds.some(id => id.equals(objId))) {
                objectIds.push(objId);
            }
        } else if (val) {
            if (!names.some(n => n.toLowerCase().trim() === val.toLowerCase().trim())) {
                names.push(val);
            }
        }
        if (itemName && !names.some(n => n.toLowerCase().trim() === itemName.toLowerCase().trim())) {
            names.push(itemName);
        }
    }

    // Resolve missing names from ObjectIds
    if (objectIds.length > 0) {
        const foundByIds = await Skill.find({ _id: { $in: objectIds } }).select("_id name").lean();
        foundByIds.forEach(s => {
            if (!names.some(n => n.toLowerCase().trim() === s.name.toLowerCase().trim())) {
                names.push(s.name);
            }
        });
    }

    // Resolve missing ObjectIds from names (case-insensitive)
    if (names.length > 0) {
        const nameRegexes = names.map(n => new RegExp(`^${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, "i"));
        const foundByNames = await Skill.find({ name: { $in: nameRegexes } }).select("_id name").lean();
        foundByNames.forEach(s => {
            if (!objectIds.some(id => id.equals(s._id))) {
                objectIds.push(s._id);
            }
            // Canonicalize name
            const matchIdx = names.findIndex(n => n.toLowerCase().trim() === s.name.toLowerCase().trim());
            if (matchIdx !== -1) {
                names[matchIdx] = s.name;
            } else {
                names.push(s.name);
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
