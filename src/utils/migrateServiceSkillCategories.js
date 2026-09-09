const mongoose = require("mongoose");
const Service = require("../modals/serviceModel");
require("../modals/ServiceSubCategoryModal");
require("../modals/ServiceCategory");

// Known Category / SubCategory ObjectIds
const NURSE_CATEGORY_ID = "69e752b0066807660fe9fbb4"; // Nurse Category ID

const MALE_BASIC_SUBCAT_ID = "69e765c7066807660fe9fbcd";
const FEMALE_BASIC_SUBCAT_ID = "69e86b2f066807660fe9fdd3";

const MALE_ADVANCE_SUBCAT_ID = "69e768f3066807660fe9fbde";
const FEMALE_ADVANCE_SUBCAT_ID = "69e86bce066807660fe9fdd5";

const NURSE_SUBCAT_IDS = [
    "69e88ecb066807660fea0075", // Nurse Standard
    "69e88f1b066807660fea0079"  // Nurse Advance
];

const KNOWN_RECURRING_SUBCATS = [
    MALE_BASIC_SUBCAT_ID,
    FEMALE_BASIC_SUBCAT_ID,
    MALE_ADVANCE_SUBCAT_ID,
    FEMALE_ADVANCE_SUBCAT_ID,
    ...NURSE_SUBCAT_IDS
];

const migrateServiceSkillCategories = async () => {
    try {
        const pending = await Service.countDocuments({
            subCategory: { $in: KNOWN_RECURRING_SUBCATS },
            skillCategory: null
        });

        if (pending === 0) {
            return { success: true, message: "No services pending skillCategory migration." };
        }

        console.log(`--- Starting Service skillCategory Migration (${pending} pending) ---`);
        const services = await Service.find().populate({
            path: "subCategory",
            select: "name category",
            populate: { path: "category", select: "name" }
        });

        let updatedCount = 0;
        const summary = [];

        for (const service of services) {
            const serviceType = (service.serviceType || "").toLowerCase().trim();
            const subCatId = service.subCategory?._id ? service.subCategory._id.toString() : (service.subCategory ? service.subCategory.toString() : null);
            const parentCatId = service.subCategory?.category?._id ? service.subCategory.category._id.toString() : null;

            let targetSkillCategoryId = null;
            let assignedType = "NONE (One-Time or Other)";

            if (serviceType === "one time") {
                targetSkillCategoryId = null;
                assignedType = "NONE (One-time service)";
            } else if (parentCatId === NURSE_CATEGORY_ID || NURSE_SUBCAT_IDS.includes(subCatId)) {
                targetSkillCategoryId = new mongoose.Types.ObjectId(NURSE_CATEGORY_ID);
                assignedType = "NURSE";
            } else if (subCatId === MALE_ADVANCE_SUBCAT_ID || subCatId === FEMALE_ADVANCE_SUBCAT_ID) {
                targetSkillCategoryId = new mongoose.Types.ObjectId(subCatId);
                assignedType = "GDA ADVANCE";
            } else if (subCatId === MALE_BASIC_SUBCAT_ID || subCatId === FEMALE_BASIC_SUBCAT_ID) {
                targetSkillCategoryId = new mongoose.Types.ObjectId(subCatId);
                assignedType = "GDA BASIC";
            }

            service.skillCategory = targetSkillCategoryId;
            await service.save();
            updatedCount++;

            summary.push({
                name: service.name,
                serviceType: service.serviceType,
                skillCategory: targetSkillCategoryId ? targetSkillCategoryId.toString() : null,
                assignedType
            });
        }

        console.log(`--- Migration complete: updated ${updatedCount} services ---`);
        return { success: true, count: updatedCount, summary };
    } catch (error) {
        console.error("Error migrating service skillCategory:", error);
        throw error;
    }
};

module.exports = migrateServiceSkillCategories;
