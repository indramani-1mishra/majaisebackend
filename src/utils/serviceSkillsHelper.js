const mongoose = require("mongoose");
const Service = require("../modals/serviceModel");
const Skill = require("../modals/skillModel");
require("../modals/ServiceSubCategoryModal");
require("../modals/ServiceCategory");

// Category & SubCategory ID mapping to Skill Category (ID-based matching)
const SKILL_CATEGORY_ID_MAP = {
    // Nurse Category ID
    "69e752b0066807660fe9fbb4": "NURSE",
    // Nurse SubCategory IDs
    "69e88ecb066807660fea0075": "NURSE",
    "69e88f1b066807660fea0079": "NURSE",

    // Advance Attendant SubCategory IDs
    "69e768f3066807660fe9fbde": "GDA ADVANCE", // Male Advance
    "69e86bce066807660fe9fdd5": "GDA ADVANCE", // Female Advance

    // Basic Attendant SubCategory IDs
    "69e765c7066807660fe9fbcd": "GDA BASIC",   // Male Basic
    "69e86b2f066807660fe9fdd3": "GDA BASIC"    // Female Basic
};

/**
 * Returns the relevant skills for a given service according to its skillCategory ID.
 * ID-Based Rules:
 *  - No skillCategory / "one time" services -> showSkills: false, skills: []
 *  - Nurse Category ID                      -> showSkills: true, category: "NURSE", skills: [NURSE skills]
 *  - GDA Advance SubCategory ID             -> showSkills: true, category: "GDA ADVANCE", skills: [GDA ADVANCE skills]
 *  - GDA Basic SubCategory ID               -> showSkills: true, category: "GDA BASIC", skills: [GDA BASIC skills]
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

<<<<<<< HEAD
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
=======
    // Check by ID (no character/string matching!)
    const skillCatId = service.skillCategory ? service.skillCategory.toString() : null;
    const subCatId = service.subCategory?._id ? service.subCategory._id.toString() : (service.subCategory ? service.subCategory.toString() : null);
    const parentCatId = service.subCategory?.category?._id ? service.subCategory.category._id.toString() : null;

    let targetSkillCategory = SKILL_CATEGORY_ID_MAP[skillCatId] || SKILL_CATEGORY_ID_MAP[subCatId] || SKILL_CATEGORY_ID_MAP[parentCatId] || null;

    // 1. One Time Services or services without an assigned skill category: Skills must NOT be shown
    if (serviceType === "one time" || !targetSkillCategory) {
>>>>>>> c2dd178125b20428aed88532d766f01926371f03
        return {
            serviceId: service._id,
            serviceName: service.name,
            serviceType: service.serviceType,
            showSkills: false,
            skillCategory: null,
<<<<<<< HEAD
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
=======
            message: "Skills are not applicable for this service",
            skills: []
        };
    }

    // Optional plan override (e.g. ?plan=advance on GDA service)
    const selectedPlan = (plan || "").toLowerCase().trim();
    if (selectedPlan === "advance" && targetSkillCategory === "GDA BASIC") {
        targetSkillCategory = "GDA ADVANCE";
    } else if (selectedPlan === "basic" && targetSkillCategory === "GDA ADVANCE") {
        targetSkillCategory = "GDA BASIC";
    }

    // Fetch skills directly matching target category
    const skills = await Skill.find({ category: targetSkillCategory, isActive: true })
>>>>>>> c2dd178125b20428aed88532d766f01926371f03
        .select("_id name category")
        .sort({ name: 1 })
        .lean();

    return {
        serviceId: service._id,
        serviceName: service.name,
        serviceType: service.serviceType,
        showSkills: true,
<<<<<<< HEAD
        skillCategory: "GDA BASIC",
        skills: basicSkills,
        availableSkills: basicSkills
=======
        skillCategory: targetSkillCategory,
        skills
>>>>>>> c2dd178125b20428aed88532d766f01926371f03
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
