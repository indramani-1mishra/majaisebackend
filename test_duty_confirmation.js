const assert = require("assert");
const mongoose = require("mongoose");
const DutyConfirmation = require("./src/modals/dutyConfirmationModel");
const dutyConfirmationController = require("./src/controllers/dutyConfirmationController");
const dutyConfirmationRoutes = require("./src/routes/dutyConfirmationRoutes");
const Worker = require("./src/modals/workerModel");
const JobCard = require("./src/modals/jobcartModel");
const WorkerTransactionHistoryRepository = require("./src/repository/WorkerTransactionHistoryRepo");

// Helper to mock Express req and res
function mockResponse() {
    const res = {
        statusCode: 200,
        headers: {},
        jsonData: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(data) {
            this.jsonData = data;
            return this;
        }
    };
    return res;
}

async function runTests() {
    console.log("=========================================================");
    console.log("🚀 STARTING DUTY CONFIRMATION (12-HR) BACKEND TEST SUITE");
    console.log("=========================================================\n");

    let passedCount = 0;
    let failedCount = 0;

    function test(name, fn) {
        try {
            fn();
            console.log(`  ✓ PASSED: ${name}`);
            passedCount++;
        } catch (err) {
            console.error(`  ✗ FAILED: ${name}`);
            console.error(`    Error: ${err.message}`);
            failedCount++;
        }
    }

    async function asyncTest(name, fn) {
        try {
            await fn();
            console.log(`  ✓ PASSED: ${name}`);
            passedCount++;
        } catch (err) {
            console.error(`  ✗ FAILED: ${name}`);
            console.error(`    Error: ${err.message}`);
            failedCount++;
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 1. MODEL SCHEMA & VALIDATION TESTS
    // ─────────────────────────────────────────────────────────────────────────
    console.log("--- 1. DutyConfirmation Model Tests ---");

    test("Valid DutyConfirmation document passes validation", () => {
        const doc = new DutyConfirmation({
            workerId: new mongoose.Types.ObjectId(),
            jobId: new mongoose.Types.ObjectId(),
            shiftDate: "2026-11-23",
            scheduledStartTime: new Date(),
            shiftType: "12hr"
        });
        const err = doc.validateSync();
        assert.strictEqual(err, undefined);
        assert.strictEqual(doc.status, "PENDING");
        assert.strictEqual(doc.needsReplacement, false);
        assert.strictEqual(doc.penalty.status, "NONE");
    });

    test("Missing required shiftDate fails validation", () => {
        const doc = new DutyConfirmation({
            workerId: new mongoose.Types.ObjectId(),
            jobId: new mongoose.Types.ObjectId(),
            scheduledStartTime: new Date()
        });
        const err = doc.validateSync();
        assert(err && err.errors["shiftDate"], "Should fail without shiftDate");
    });

    test("Invalid status enum is rejected", () => {
        const doc = new DutyConfirmation({
            workerId: new mongoose.Types.ObjectId(),
            jobId: new mongoose.Types.ObjectId(),
            shiftDate: "2026-11-23",
            scheduledStartTime: new Date(),
            status: "INVALID_STATUS"
        });
        const err = doc.validateSync();
        assert(err && err.errors["status"], "Should reject invalid status enum");
    });

    // ─────────────────────────────────────────────────────────────────────────
    // 2. CONTROLLER: respondToDutyConfirmation TESTS
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n--- 2. respondToDutyConfirmation Controller Tests ---");

    await asyncTest("Missing required fields returns 400", async () => {
        const req = { body: { workerId: "65b9dbf8a7c23a0000000001" } };
        const res = mockResponse();
        await dutyConfirmationController.respondToDutyConfirmation(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(res.jsonData.success, false);
    });

    await asyncTest("Invalid ObjectId strings return 400", async () => {
        const req = { body: { workerId: "bad-id", jobId: "bad-job", status: "CONFIRMED" } };
        const res = mockResponse();
        await dutyConfirmationController.respondToDutyConfirmation(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(res.jsonData.success, false);
    });

    await asyncTest("Invalid status value returns 400", async () => {
        const req = {
            body: {
                workerId: new mongoose.Types.ObjectId().toString(),
                jobId: new mongoose.Types.ObjectId().toString(),
                status: "MAYBE_LATER"
            }
        };
        const res = mockResponse();
        await dutyConfirmationController.respondToDutyConfirmation(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert(res.jsonData.message.includes("Invalid status"));
    });

    await asyncTest("YES response updates status to CONFIRMED with no replacement needed", async () => {
        const mockWorkerId = new mongoose.Types.ObjectId();
        const mockJobId = new mongoose.Types.ObjectId();

        const fakeWorker = {
            _id: mockWorkerId,
            name: "Rajesh Nurse",
            phone: "9876543210",
            workerBookingSlot: [{ jobCardId: mockJobId, status: "assigned" }],
            save: async function() { return this; }
        };

        const fakeJob = {
            _id: mockJobId,
            patientDetails: { name: "Anand Verma", phone: "9123456789" },
            perDayNurseCost: 1200,
            checkInTime: new Date()
        };

        const fakeDuty = {
            _id: new mongoose.Types.ObjectId(),
            workerId: mockWorkerId,
            jobId: mockJobId,
            shiftDate: "2026-11-23",
            status: "PENDING",
            penalty: {},
            save: async function() { return this; }
        };

        const origWorkerFindById = Worker.findById;
        const origJobFindById = JobCard.findById;
        const origDutyFindOne = DutyConfirmation.findOne;

        Worker.findById = async () => fakeWorker;
        JobCard.findById = async () => fakeJob;
        DutyConfirmation.findOne = async () => fakeDuty;

        const req = {
            body: {
                workerId: mockWorkerId.toString(),
                jobId: mockJobId.toString(),
                status: "CONFIRMED"
            }
        };
        const res = mockResponse();

        await dutyConfirmationController.respondToDutyConfirmation(req, res);

        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(res.jsonData.success, true);
        assert.strictEqual(res.jsonData.data.status, "CONFIRMED");
        assert.strictEqual(res.jsonData.data.needsReplacement, false);
        assert(res.jsonData.data.confirmedAt !== undefined);

        // Restore
        Worker.findById = origWorkerFindById;
        JobCard.findById = origJobFindById;
        DutyConfirmation.findOne = origDutyFindOne;
    });

    await asyncTest("NO response marks status DECLINED, sets needsReplacement=true and calculates 2-day penalty", async () => {
        const mockWorkerId = new mongoose.Types.ObjectId();
        const mockJobId = new mongoose.Types.ObjectId();

        const fakeWorker = {
            _id: mockWorkerId,
            name: "Pooja Sharma",
            phone: "9876543210"
        };

        const fakeJob = {
            _id: mockJobId,
            patientDetails: { name: "Suresh Gupta", phone: "9123456789" },
            perDayNurseCost: 1500, // 2 days should be 3000
            checkInTime: new Date()
        };

        const fakeDuty = {
            _id: new mongoose.Types.ObjectId(),
            workerId: mockWorkerId,
            jobId: mockJobId,
            shiftDate: "2026-11-23",
            status: "PENDING",
            penalty: {},
            save: async function() { return this; }
        };

        const origWorkerFindById = Worker.findById;
        const origJobFindById = JobCard.findById;
        const origDutyFindOne = DutyConfirmation.findOne;

        Worker.findById = async () => fakeWorker;
        JobCard.findById = async () => fakeJob;
        DutyConfirmation.findOne = async () => fakeDuty;

        const req = {
            body: {
                workerId: mockWorkerId.toString(),
                jobId: mockJobId.toString(),
                status: "DECLINED",
                reason: "Family emergency"
            }
        };
        const res = mockResponse();

        await dutyConfirmationController.respondToDutyConfirmation(req, res);

        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(res.jsonData.success, true);
        assert.strictEqual(res.jsonData.data.status, "DECLINED");
        assert.strictEqual(res.jsonData.data.needsReplacement, true);
        assert.strictEqual(res.jsonData.data.penalty.eligibleAmount, 3000); // 1500 * 2
        assert.strictEqual(res.jsonData.data.penalty.status, "PENDING_REVIEW");

        // Restore
        Worker.findById = origWorkerFindById;
        JobCard.findById = origJobFindById;
        DutyConfirmation.findOne = origDutyFindOne;
    });

    // ─────────────────────────────────────────────────────────────────────────
    // 3. ROUTE REGISTRATION TESTS
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n--- 3. Route Registration Tests ---");

    test("All required duty confirmation routes are mounted", () => {
        const routes = dutyConfirmationRoutes.stack.map(layer => ({
            path: layer.route?.path,
            methods: layer.route ? Object.keys(layer.route.methods) : []
        })).filter(r => r.path);

        const expectedRoutes = [
            { path: "/respond", method: "post" },
            { path: "/", method: "get" },
            { path: "/worker/:workerId", method: "get" },
            { path: "/:id/penalty", method: "post" }
        ];

        for (const expected of expectedRoutes) {
            const found = routes.find(r => r.path === expected.path && r.methods.includes(expected.method));
            assert(found, `Expected route ${expected.method.toUpperCase()} ${expected.path} should be registered in dutyConfirmationRoutes`);
        }
    });

    // ─────────────────────────────────────────────────────────────────────────
    // SUMMARY
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n=========================================================");
    console.log(`TOTAL TESTS: ${passedCount + failedCount}`);
    console.log(`PASSED: ${passedCount}`);
    console.log(`FAILED: ${failedCount}`);
    console.log("=========================================================");

    if (failedCount > 0) {
        process.exit(1);
    } else {
        console.log("🎉 ALL TESTS PASSED SUCCESSFULLY!\n");
        process.exit(0);
    }
}

runTests().catch(err => {
    console.error("FATAL ERROR IN TEST SUITE:", err);
    process.exit(1);
});
