const assert = require("assert");
const mongoose = require("mongoose");
const WorkerLocationEvent = require("./src/modals/workerLocationEventModel");
const Worker = require("./src/modals/workerModel");
const locationController = require("./src/controllers/locationController");
const locationRoutes = require("./src/routes/locationRoutes");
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
    console.log("=================================================");
    console.log("🚀 STARTING BACKEND LOCATION MONITORING TEST SUITE");
    console.log("=================================================\n");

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
    console.log("--- 1. WorkerLocationEvent Model Tests ---");

    test("Valid document passes validation without error", () => {
        const doc = new WorkerLocationEvent({
            workerId: new mongoose.Types.ObjectId(),
            jobId: new mongoose.Types.ObjectId(),
            eventType: "LOCATION_DISABLED",
            lastKnownLocation: {
                latitude: 28.5355,
                longitude: 77.3910,
                address: "Noida Sector 62"
            }
        });
        const err = doc.validateSync();
        assert.strictEqual(err, undefined, "Valid document should not produce validation errors");
        assert.strictEqual(doc.status, "UNRESOLVED", "Default status should be UNRESOLVED");
        assert.strictEqual(doc.penalty.status, "NONE", "Default penalty status should be NONE");
        assert.strictEqual(doc.durationSeconds, 0, "Default durationSeconds should be 0");
    });

    test("Missing required workerId throws validation error", () => {
        const doc = new WorkerLocationEvent({
            jobId: new mongoose.Types.ObjectId(),
            eventType: "LOCATION_DISABLED"
        });
        const err = doc.validateSync();
        assert(err && err.errors["workerId"], "Should fail without workerId");
    });

    test("Missing required jobId throws validation error", () => {
        const doc = new WorkerLocationEvent({
            workerId: new mongoose.Types.ObjectId(),
            eventType: "LOCATION_DISABLED"
        });
        const err = doc.validateSync();
        assert(err && err.errors["jobId"], "Should fail without jobId");
    });

    test("Missing required eventType throws validation error", () => {
        const doc = new WorkerLocationEvent({
            workerId: new mongoose.Types.ObjectId(),
            jobId: new mongoose.Types.ObjectId()
        });
        const err = doc.validateSync();
        assert(err && err.errors["eventType"], "Should fail without eventType");
    });

    test("Invalid eventType enum is rejected", () => {
        const doc = new WorkerLocationEvent({
            workerId: new mongoose.Types.ObjectId(),
            jobId: new mongoose.Types.ObjectId(),
            eventType: "INVALID_EVENT_TYPE"
        });
        const err = doc.validateSync();
        assert(err && err.errors["eventType"], "Invalid eventType should fail enum check");
    });

    test("All valid eventType enums are accepted", () => {
        const validTypes = ["LOCATION_DISABLED", "PERMISSION_REVOKED", "HEARTBEAT_TIMEOUT", "LOCATION_NOT_FETCHED", "LOCATION_RESTORED"];
        for (const type of validTypes) {
            const doc = new WorkerLocationEvent({
                workerId: new mongoose.Types.ObjectId(),
                jobId: new mongoose.Types.ObjectId(),
                eventType: type
            });
            const err = doc.validateSync();
            assert.strictEqual(err, undefined, `eventType ${type} should be valid`);
        }
    });

    test("All valid status enums are accepted", () => {
        const validStatuses = ["UNRESOLVED", "RESTORED", "RESOLVED", "PENALIZED"];
        for (const status of validStatuses) {
            const doc = new WorkerLocationEvent({
                workerId: new mongoose.Types.ObjectId(),
                jobId: new mongoose.Types.ObjectId(),
                eventType: "LOCATION_DISABLED",
                status: status
            });
            const err = doc.validateSync();
            assert.strictEqual(err, undefined, `status ${status} should be valid`);
        }
    });

    // ─────────────────────────────────────────────────────────────────────────
    // 2. CONTROLLER: recordLocationEvent TESTS
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n--- 2. recordLocationEvent Controller Tests ---");

    await asyncTest("recordLocationEvent returns 400 when targetId is missing", async () => {
        const req = { body: { jobId: "65b9dbf8a7c23a0000000001", eventType: "LOCATION_DISABLED" } };
        const res = mockResponse();
        await locationController.recordLocationEvent(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(res.jsonData.success, false);
        assert(res.jsonData.message.includes("targetId"));
    });

    await asyncTest("recordLocationEvent returns 400 when jobId is missing", async () => {
        const req = { body: { targetId: "65b9dbf8a7c23a0000000001", eventType: "LOCATION_DISABLED" } };
        const res = mockResponse();
        await locationController.recordLocationEvent(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(res.jsonData.success, false);
        assert(res.jsonData.message.includes("jobId"));
    });

    await asyncTest("recordLocationEvent returns 400 when eventType is missing", async () => {
        const req = { body: { targetId: "65b9dbf8a7c23a0000000001", jobId: "65b9dbf8a7c23a0000000002" } };
        const res = mockResponse();
        await locationController.recordLocationEvent(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(res.jsonData.success, false);
        assert(res.jsonData.message.includes("eventType"));
    });

    await asyncTest("recordLocationEvent returns 400 when IDs are not valid ObjectIds", async () => {
        const req = { body: { targetId: "invalid-id", jobId: "invalid-job-id", eventType: "LOCATION_DISABLED" } };
        const res = mockResponse();
        await locationController.recordLocationEvent(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(res.jsonData.success, false);
        assert(res.jsonData.message.includes("Valid targetId and jobId"));
    });

    // ─────────────────────────────────────────────────────────────────────────
    // 3. CONTROLLER: approveLocationPenalty TESTS
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n--- 3. approveLocationPenalty Controller Tests ---");

    await asyncTest("approveLocationPenalty returns 400 when alertId is missing", async () => {
        const req = { body: { amount: 200 } };
        const res = mockResponse();
        await locationController.approveLocationPenalty(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(res.jsonData.success, false);
        assert(res.jsonData.message.includes("Valid alertId"));
    });

    await asyncTest("approveLocationPenalty returns 400 when alertId is invalid ObjectId", async () => {
        const req = { body: { alertId: "invalid-alert-id", amount: 200 } };
        const res = mockResponse();
        await locationController.approveLocationPenalty(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(res.jsonData.success, false);
    });

    await asyncTest("approveLocationPenalty returns 400 when amount is missing", async () => {
        const req = { body: { alertId: "65b9dbf8a7c23a0000000001" } };
        const res = mockResponse();
        await locationController.approveLocationPenalty(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(res.jsonData.success, false);
    });

    await asyncTest("approveLocationPenalty returns 400 when amount is 0 or negative", async () => {
        const req = { body: { alertId: "65b9dbf8a7c23a0000000001", amount: -50 } };
        const res = mockResponse();
        await locationController.approveLocationPenalty(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(res.jsonData.success, false);
    });

    await asyncTest("approveLocationPenalty returns 404 when alert does not exist", async () => {
        const origFindById = WorkerLocationEvent.findById;
        WorkerLocationEvent.findById = async () => null;

        const req = { body: { alertId: new mongoose.Types.ObjectId().toString(), amount: 150 } };
        const res = mockResponse();
        await locationController.approveLocationPenalty(req, res);
        assert.strictEqual(res.statusCode, 404);
        assert.strictEqual(res.jsonData.message, "Location alert not found");

        WorkerLocationEvent.findById = origFindById;
    });

    await asyncTest("approveLocationPenalty returns 400 when alert is already penalized", async () => {
        const origFindById = WorkerLocationEvent.findById;
        WorkerLocationEvent.findById = async () => ({
            _id: new mongoose.Types.ObjectId(),
            status: "PENALIZED"
        });

        const req = { body: { alertId: new mongoose.Types.ObjectId().toString(), amount: 150 } };
        const res = mockResponse();
        await locationController.approveLocationPenalty(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert(res.jsonData.message.includes("already been approved"));

        WorkerLocationEvent.findById = origFindById;
    });

    await asyncTest("approveLocationPenalty successfully deducts balance and creates transaction", async () => {
        const mockWorkerId = new mongoose.Types.ObjectId();
        const mockJobId = new mongoose.Types.ObjectId();

        const fakeAlert = {
            _id: new mongoose.Types.ObjectId(),
            workerId: mockWorkerId,
            jobId: mockJobId,
            status: "UNRESOLVED",
            penalty: {},
            save: async function() { return this; }
        };

        const fakeWorker = {
            _id: mockWorkerId,
            name: "Test Nurse",
            availableBalance: 2000,
            save: async function() { return this; }
        };

        const origAlertFindById = WorkerLocationEvent.findById;
        const origWorkerFindById = Worker.findById;
        const origCreateTransaction = WorkerTransactionHistoryRepository.createTransaction;

        WorkerLocationEvent.findById = async () => fakeAlert;
        Worker.findById = async () => fakeWorker;
        let createdTransactionData = null;
        WorkerTransactionHistoryRepository.createTransaction = async (data) => {
            createdTransactionData = data;
            return { _id: new mongoose.Types.ObjectId(), ...data };
        };

        const req = {
            body: { alertId: fakeAlert._id.toString(), amount: 300, remarks: "Shift GPS violation" },
            user: { id: "admin-123" }
        };
        const res = mockResponse();

        await locationController.approveLocationPenalty(req, res);

        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(res.jsonData.success, true);
        assert.strictEqual(fakeAlert.status, "PENALIZED");
        assert.strictEqual(fakeAlert.penalty.amount, 300);
        assert.strictEqual(fakeAlert.penalty.status, "APPROVED");
        assert.strictEqual(fakeWorker.availableBalance, 1700); // 2000 - 300
        assert.strictEqual(res.jsonData.data.newBalance, 1700);
        assert.strictEqual(createdTransactionData.amount, 300);
        assert.strictEqual(createdTransactionData.transactionType, "deduction");
        assert.strictEqual(createdTransactionData.status, "debited");
        assert.strictEqual(createdTransactionData.balanceAfterTransaction, 1700);

        // Restore
        WorkerLocationEvent.findById = origAlertFindById;
        Worker.findById = origWorkerFindById;
        WorkerTransactionHistoryRepository.createTransaction = origCreateTransaction;
    });

    // ─────────────────────────────────────────────────────────────────────────
    // 4. CONTROLLER: resolveLocationAlert TESTS
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n--- 4. resolveLocationAlert Controller Tests ---");

    await asyncTest("resolveLocationAlert returns 400 for invalid alert ID format", async () => {
        const req = { params: { id: "invalid-id" }, body: { action: "WAIVE" } };
        const res = mockResponse();
        await locationController.resolveLocationAlert(req, res);
        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(res.jsonData.success, false);
    });

    await asyncTest("resolveLocationAlert returns 404 for a non-existent alert ID", async () => {
        const origFindById = WorkerLocationEvent.findById;
        WorkerLocationEvent.findById = async () => null;

        const dummyId = new mongoose.Types.ObjectId().toString();
        const req = { params: { id: dummyId }, body: { action: "WAIVE", remarks: "Basement no network" } };
        const res = mockResponse();
        await locationController.resolveLocationAlert(req, res);
        assert.strictEqual(res.statusCode, 404);
        assert.strictEqual(res.jsonData.success, false);

        WorkerLocationEvent.findById = origFindById;
    });

    await asyncTest("resolveLocationAlert marks status RESOLVED and penalty WAIVED", async () => {
        const fakeAlert = {
            _id: new mongoose.Types.ObjectId(),
            status: "UNRESOLVED",
            penalty: { status: "NONE" },
            save: async function() { return this; }
        };

        const origFindById = WorkerLocationEvent.findById;
        WorkerLocationEvent.findById = async () => fakeAlert;

        const req = {
            params: { id: fakeAlert._id.toString() },
            body: { action: "WAIVE", remarks: "Cellular outage approved by supervisor" },
            user: { id: "admin-123" }
        };
        const res = mockResponse();

        await locationController.resolveLocationAlert(req, res);

        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(res.jsonData.success, true);
        assert.strictEqual(fakeAlert.status, "RESOLVED");
        assert.strictEqual(fakeAlert.penalty.status, "WAIVED");
        assert.strictEqual(fakeAlert.penalty.remarks, "Cellular outage approved by supervisor");

        WorkerLocationEvent.findById = origFindById;
    });

    // ─────────────────────────────────────────────────────────────────────────
    // 5. ROUTE INTEGRITY TESTS
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n--- 5. Route Registration Tests ---");

    test("All required location routes are properly registered on router", () => {
        const routes = locationRoutes.stack.map(layer => ({
            path: layer.route?.path,
            methods: layer.route ? Object.keys(layer.route.methods) : []
        })).filter(r => r.path);

        const expectedRoutes = [
            { path: "/request", method: "post" },
            { path: "/latest", method: "get" },
            { path: "/report", method: "post" },
            { path: "/event", method: "post" },
            { path: "/worker-status", method: "post" },
            { path: "/worker-status/:workerId", method: "get" },
            { path: "/alerts", method: "get" },
            { path: "/alerts/:id/resolve", method: "post" },
            { path: "/penalties/approve", method: "post" },
            { path: "/getworkerdirection", method: "post" },
            { path: "/getworkerlocationhistory", method: "get" },
            { path: "/nearby-places", method: "get" }
        ];

        for (const expected of expectedRoutes) {
            const found = routes.find(r => r.path === expected.path && r.methods.includes(expected.method));
            assert(found, `Expected route ${expected.method.toUpperCase()} ${expected.path} should be registered in locationRoutes`);
        }
    });

    await asyncTest("syncWorkerLocationStatus updates Worker profile and flags ongoing-work non-compliance", async () => {
        const JobCard = require("./src/modals/jobcartModel");
        const LocationLog = require("./src/modals/locationLogModel");
        const mockWorkerId = new mongoose.Types.ObjectId();
        const mockJobId = new mongoose.Types.ObjectId();

        const fakeWorker = {
            _id: mockWorkerId,
            name: "Anita Devi",
            phone: "9998887776",
            locationStatus: {},
            save: async function() { return this; }
        };

        const origWorkerFindById = Worker.findById;
        const origJobFindOne = JobCard.findOne;
        const origEventFindOne = WorkerLocationEvent.findOne;
        const origEventCreate = WorkerLocationEvent.create;
        const origLogFindOne = LocationLog.findOne;

        Worker.findById = async () => fakeWorker;
        JobCard.findOne = () => ({ sort: async () => ({ _id: mockJobId, patientDetails: { name: "Patient A" } }) });
        WorkerLocationEvent.findOne = () => ({ sort: async () => null });
        let createdEvent = null;
        WorkerLocationEvent.create = async (data) => {
            createdEvent = { _id: new mongoose.Types.ObjectId(), ...data };
            return createdEvent;
        };
        LocationLog.findOne = () => ({ sort: async () => null });

        const req = {
            body: {
                workerId: mockWorkerId.toString(),
                isGpsOn: false,
                permissionState: "WHILE_USING",
                locationFetched: false
            }
        };
        const res = mockResponse();
        await locationController.syncWorkerLocationStatus(req, res);

        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(fakeWorker.locationStatus.status, "GPS_OFF");
        assert.strictEqual(fakeWorker.locationStatus.isCompliant, false);
        assert(createdEvent !== null && createdEvent.eventType === "LOCATION_DISABLED");

        Worker.findById = origWorkerFindById;
        JobCard.findOne = origJobFindOne;
        WorkerLocationEvent.findOne = origEventFindOne;
        WorkerLocationEvent.create = origEventCreate;
        LocationLog.findOne = origLogFindOne;
    });

    await asyncTest("syncWorkerLocationStatus alerts admin immediately when compulsory permissions denied/revoked even without ongoing job", async () => {
        const JobCard = require("./src/modals/jobcartModel");
        const socketUtils = require("./src/utils/socket");
        const mockWorkerId = new mongoose.Types.ObjectId();

        const fakeWorker = {
            _id: mockWorkerId,
            name: "Raju Sharma",
            phone: "8887776665",
            locationStatus: { isCompliant: true },
            save: async function () { return this; }
        };

        const emitted = [];
        const origGetIo = socketUtils.getIo;
        const origWorkerFindById = Worker.findById;
        const origJobFindOne = JobCard.findOne;

        socketUtils.getIo = () => ({
            to: (room) => ({
                emit: (event, payload) => emitted.push({ room, event, payload })
            })
        });
        Worker.findById = async () => fakeWorker;
        JobCard.findOne = () => ({ sort: async () => null });

        try {
            const req = {
                body: {
                    workerId: mockWorkerId.toString(),
                    isGpsOn: true,
                    permissionState: "ALWAYS",
                    locationFetched: true,
                    hasNotifications: false,
                    canDrawOverlays: false,
                    batteryUnrestricted: true
                }
            };
            const res = mockResponse();
            await locationController.syncWorkerLocationStatus(req, res);

            assert.strictEqual(res.statusCode, 200);
            assert.strictEqual(fakeWorker.locationStatus.status, "PERMISSION_DENIED");
            assert.strictEqual(fakeWorker.locationStatus.isCompliant, false);
            assert(fakeWorker.locationStatus.missingPermissions.includes("NOTIFICATIONS"));
            assert(fakeWorker.locationStatus.missingPermissions.includes("DISPLAY_OVER_APPS"));
            const violationEvt = emitted.find(e => e.event === "worker_permission_violation");
            assert(violationEvt && violationEvt.room === "admin_room");
        } finally {
            socketUtils.getIo = origGetIo;
            Worker.findById = origWorkerFindById;
            JobCard.findOne = origJobFindOne;
        }
    });

    // ─────────────────────────────────────────────────────────────────────────
    // SUMMARY
    // ─────────────────────────────────────────────────────────────────────────
    console.log("\n=================================================");
    console.log(`TOTAL TESTS: ${passedCount + failedCount}`);
    console.log(`PASSED: ${passedCount}`);
    console.log(`FAILED: ${failedCount}`);
    console.log("=================================================");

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
