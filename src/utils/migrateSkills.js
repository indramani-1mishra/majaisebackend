const Skill = require("../modals/skillModel");

const GDA_ADVANCE_SKILL_NAMES = [
    "Cannula",
    "Blood Pressure & Sugar Checking",
    "IV Drip Management",
    "Injection",
    "Ryle's Tube (RT) Care",
    "Suction Care",
    "Urine Bag / Catheter Bag Care"
];

const migrateSkills = async () => {
    try {
        // Only run if there are legacy "GDA" skills or unmigrated records
        const pendingMigration = await Skill.countDocuments({ category: "GDA" });
        if (pendingMigration === 0) {
            return { success: true, message: "No legacy GDA skills to migrate." };
        }

        console.log(`--- Starting Skills Category Migration (${pendingMigration} pending) ---`);

        const gdaSkills = await Skill.find({
            $or: [
                { category: "GDA" },
                { category: "GDA BASIC" },
                { category: "GDA ADVANCE" }
            ]
        });

        let advanceCount = 0;
        let basicCount = 0;

        for (const skill of gdaSkills) {
            const skillNameLower = (skill.name || "").trim().toLowerCase();
            const shouldBeAdvance = GDA_ADVANCE_SKILL_NAMES.some(
                adv => adv.trim().toLowerCase() === skillNameLower
            );

            const targetCategory = shouldBeAdvance ? "GDA ADVANCE" : "GDA BASIC";

            if (skill.category !== targetCategory) {
                skill.category = targetCategory;
                await skill.save();
                console.log(`[UPDATED] "${skill.name}" -> ${targetCategory}`);
            }

            if (shouldBeAdvance) {
                advanceCount++;
            } else {
                basicCount++;
            }
        }

        const allSkills = await Skill.find({}).lean();
        const categorySummary = allSkills.reduce((acc, s) => {
            acc[s.category] = (acc[s.category] || 0) + 1;
            return acc;
        }, {});

        console.log("--- Skills Category Migration Completed ---");
        console.log("Summary:", {
            totalSkills: allSkills.length,
            gdaAdvanceTotal: advanceCount,
            gdaBasicTotal: basicCount,
            distribution: categorySummary
        });

        return {
            success: true,
            categorySummary
        };
    } catch (error) {
        console.error("Error in migrateSkills:", error);
        throw error;
    }
};

module.exports = migrateSkills;
