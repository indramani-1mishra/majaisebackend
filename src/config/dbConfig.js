const mongoose = require('mongoose');
const { MONGO_URL } = require('./serverConfig');
const { LOCAL_MONGO_URL } = require('./serverConfig');
const { NODE_ENV } = require('./serverConfig')
const connectToDatabase = async () => {
    try {
        const url = NODE_ENV === "local" ? LOCAL_MONGO_URL : MONGO_URL;
        console.log("Connecting to database..." + url);
        await mongoose.connect(url);
        console.log("Database connected successfully");

        // Ensure workerId index on workers collection is partial and sparse so unapproved workers (null workerId) do not collide
        try {
            const workersCol = mongoose.connection.db.collection('workers');
            const indexes = await workersCol.indexes();
            const workerIdIdx = indexes.find(i => i.name === 'workerId_1');
            if (!workerIdIdx) {
                await workersCol.createIndex(
                    { workerId: 1 },
                    { unique: true, partialFilterExpression: { workerId: { $type: "string" } } }
                );
                console.log("WorkerId index created with partialFilterExpression");
            } else if (!workerIdIdx.partialFilterExpression) {
                await workersCol.dropIndex('workerId_1');
                await workersCol.createIndex(
                    { workerId: 1 },
                    { unique: true, partialFilterExpression: { workerId: { $type: "string" } } }
                );
                console.log("WorkerId index updated to partialFilterExpression unique index");
            }
        } catch (idxErr) {
            console.error("Index sync check for workerId:", idxErr.message);
        }

        // Backfill activeRole for existing worker leads if missing
        try {
            const workerLeadsCol = mongoose.connection.db.collection('workerleads');
            await workerLeadsCol.updateMany(
                { activeRole: { $exists: false }, assignedHr: { $ne: null }, status: { $in: ["READY_TO_WORK", "verified"] } },
                { $set: { activeRole: "hr" } }
            );
            await workerLeadsCol.updateMany(
                { activeRole: { $exists: false }, assignedJrStaff: { $ne: null }, status: { $in: ["jrLabel", "call_attempt", "SCHEDULED", "NOT_RELEVANT"] } },
                { $set: { activeRole: "jrstaff" } }
            );
            await workerLeadsCol.updateMany(
                { activeRole: { $exists: false } },
                { $set: { activeRole: "staff" } }
            );
        } catch (leadMigrateErr) {
            console.error("WorkerLeads activeRole migration check:", leadMigrateErr.message);
        }
    } catch (error) {
        console.log("Error connecting to database", error);
    }
}

module.exports = connectToDatabase;
