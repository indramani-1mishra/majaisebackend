const LeadCounter = require("../modals/leadcounter");

async function getNextCounter() {
    try {
        let counter = await LeadCounter.findOne();
        if (!counter) {
            counter = new LeadCounter();
        }
        return counter;
    } catch (error) {
        throw error;
    }
}
async function incrementCounter(type) {
    try {
        let updateField;

        if (type === "staff") {
            updateField = { counter: 1 };
        } else if (type === "jrstaff") {
            updateField = { staffcounter: 1 };
        } else {
            throw new Error("Invalid counter type");
        }

        const counter = await LeadCounter.findOneAndUpdate(
            {},
            { $inc: updateField },
            {
                returnDocument: "after",
                upsert: true,
                setDefaultsOnInsert: true
            }
        );

        return counter;
    } catch (error) {
        throw error;
    }
}

module.exports = {
    getNextCounter,
    incrementCounter
}
