const assert = require("assert");
const mongoose = require("mongoose");
const DutyConfirmation = require("./src/modals/dutyConfirmationModel");
const dutyConfirmationController = require("./src/controllers/dutyConfirmationController");
const dutyConfirmationRoutes = require("./src/routes/dutyConfirmationRoutes");
const Worker = require("./src/modals/workerModel");
const JobCard = require("./src/modals/jobcartModel");
const Service = require("./src/modals/serviceModel");
const socketUtils = require("./src/utils/socket");
const checkInReminderService = require("./src/services/checkInReminderService");
const {
    getISTDateComponents,
    getScheduledCheckInTime,
    resolveTargetShiftWindow,
    buildISTDateTime
} = require("./src/utils/dutyTimeHelper");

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

// Helper to get a future IST check-in time (+2 hours from now on the same IST day when safe, or 23:59 IST)
function getFutureShiftToday(now = new Date()) {
    const ist = getISTDateComponents(now);
    let h = ist.hours + 2;
    let m = ist.minutes;
    if (h >= 24) {
        h = 23;
        m = 59;
    }
    return {
        hours: h,
        minutes: m,
        date: buildISTDateTime(ist.dateStr, h, m)
    };
}

function getPastShiftToday(now = new Date()) {
    const ist = getISTDateComponents(now);
    let h = ist.hours - 2;
    let m = ist.minutes;
    if (h < 0) {
        h = 0;
        m = 0;
    }
    return {
        hours: h,
        minutes: m,
        date: buildISTDateTime(ist.dateStr, h, m)
    };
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
    // 1. MODEL & TIME HELPER TESTS
    // ─────────────────────────────────────────────────────────────────────────
    console.log("--- 1. DutyConfirmation Model & IST Timing Tests ---");

    test("Valid DutyConfirmation document passes validation with new fields", () => {
        const doc = new DutyConfirmation({
            workerId: new mongoose.Types.ObjectId(),
            jobId: new mongoose.Types.ObjectId(),
            shiftDate: "2026-12-05",
            scheduledStartTime: new Date(),
            shiftType: "12hr",
            adminEscalated: false,
            lastResponseSource: "HOME_CARD"
        });
        const err = doc.validateSync();
        assert.strictEqual(err, undefined);
        assert.strictEqual(doc.status, "PENDING");
        assert.strictEqual(doc.needsReplacement, false);
        assert.strictEqual(doc.adminEscalated, false);
        assert.strictEqual(doc.lastResponseSource, "HOME_CARD");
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
            shiftDate: "2026-12-05",
            scheduledStartTime: new Date(),
            status: "INVALID_STATUS"
        });
        const err = doc.validateSync();
        assert(err && err.errors["status"], "Should reject invalid status enum");
    });

    test("Exact T-60 window calculation: 3:00 PM IST shift triggers at 2:00 PM IST, NOT 1:55 PM IST", () => {
        const checkInDate = new Date("2026-12-05T15:00:00.000+05:30"); // 3:00 PM IST
        const job = { checkInTime: checkInDate, serviceStart: new Date("2026-12-01T00:00:00.000+05:30") };
        const parsed = getScheduledCheckInTime(job);
        assert.strictEqual(parsed.hours, 15);
        assert.strictEqual(parsed.minutes, 0);

        const at155PM = new Date("2026-12-05T13:55:00.000+05:30");
        const window155 = resolveTargetShiftWindow(job, at155PM, true);
        const diff155 = (window155.scheduledStartTime.getTime() - at155PM.getTime()) / 60000;
        assert.strictEqual(diff155, 65);
        assert.strictEqual(diff155 <= 60.25, false, "Must NOT trigger at T-65 (1:55 PM)");

        const at200PM = new Date("2026-12-05T14:00:00.000+05:30");
        const window200 = resolveTargetShiftWindow(job, at200PM, true);
        const diff200 = (window200.scheduledStartTime.getTime() - at200PM.getTime()) / 60000;
        assert.strictEqual(diff200, 60);
        assert.strictEqual(diff200 <= 60.25 && diff200 >= 15, true, "MUST trigger at exact T-60 (2:00 PM)");
    });

    test("Midnight 00:15 AM IST parses as hour=0 (not 24) and future serviceStart returns null", () => {
        const jobMidnight = {
            checkInTime: new Date("2026-12-05T00:15:00.000+05:30"),
            serviceStart: new Date("2026-12-01T00:00:00.000+05:30")
        };
        const parsed = getScheduledCheckInTime(jobMidnight);
        assert.strictEqual(parsed.hours, 0);
        assert.strictEqual(parsed.minutes, 15);

        const futureJob = {
            checkInTime: new Date("2026-12-10T15:00:00.000+05:30"),
            serviceStart: new Date("2026-12-10T00:00:00.000+05:30")
        };
        const nowDec5 = new Date("2026-12-05T14:00:00.000+05:30");
        assert.strictEqual(resolveTargetShiftWindow(futureJob, nowDec5, false), null);
    });

    test("Cross-midnight 12-hour night shift (8 PM -> 8 AM) stays locked during duty hour at 1:00 AM", () => {
        const nightJob = {
            checkInTime: new Date("2026-12-05T20:00:00.000+05:30"),
            serviceStart: new Date("2026-12-01T00:00:00.000+05:30")
        };
        const at1AMDec6 = new Date("2026-12-06T01:00:00.000+05:30");
        const activeNight = resolveTargetShiftWindow(nightJob, at1AMDec6, true);
        assert.strictEqual(activeNight.shiftDate, "2026-12-05");
        assert.strictEqual(activeNight.isDuringDutyHour, true);
        assert.strictEqual(at1AMDec6.getTime() < activeNight.scheduledStartTime.getTime(), false, "Cannot change during cross-midnight duty hour");

        const at830AMDec6 = new Date("2026-12-06T08:30:00.000+05:30");
        const nextNight = resolveTargetShiftWindow(nightJob, at830AMDec6, true);
        assert.strictEqual(nextNight.shiftDate, "2026-12-06");
        assert.strictEqual(nextNight.isDuringDutyHour, false);
        assert.strictEqual(at830AMDec6.getTime() < nextNight.scheduledStartTime.getTime(), true, "Editable before tonight shift starts");
    });

    test("preferredShift fallback parses night/day shift strings when checkInTime & confirmSlot are empty", () => {
        const nightPreferred = getScheduledCheckInTime({
            patientDetails: { confirmSlot: "", preferredShift: "8 to 8 night" }
        });
        assert.strictEqual(nightPreferred.hours, 20);
        assert.strictEqual(nightPreferred.minutes, 0);

        const dayPreferred = getScheduledCheckInTime({
            patientDetails: { confirmSlot: "", preferredShift: "8 to 8 day" }
        });
        assert.strictEqual(dayPreferred.hours, 8);
        assert.strictEqual(dayPreferred.minutes, 0);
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

    await asyncTest("YES response from HOME_CARD before work hour starts confirms cleanly", async () => {
        const mockWorkerId = new mongoose.Types.ObjectId();
        const mockJobId = new mongoose.Types.ObjectId();
        const futureShift = getFutureShiftToday();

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
            checkInTime: futureShift.date,
            workers: { assigned: mockWorkerId }
        };

        const fakeDuty = {
            _id: new mongoose.Types.ObjectId(),
            workerId: mockWorkerId,
            jobId: mockJobId,
            shiftDate: getISTDateComponents().dateStr,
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
                status: "CONFIRMED",
                source: "HOME_CARD"
            }
        };
        const res = mockResponse();

        await dutyConfirmationController.respondToDutyConfirmation(req, res);

        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(res.jsonData.success, true);
        assert.strictEqual(res.jsonData.data.status, "CONFIRMED");
        assert.strictEqual(res.jsonData.data.needsReplacement, false);
        assert.strictEqual(res.jsonData.data.lastResponseSource, "HOME_CARD");
        assert(res.jsonData.data.confirmedAt !== undefined);

        Worker.findById = origWorkerFindById;
        JobCard.findById = origJobFindById;
        DutyConfirmation.findOne = origDutyFindOne;
    });

    await asyncTest("NO response marks DECLINED, sets needsReplacement=true, and switching back to YES resets penalty", async () => {
        const mockWorkerId = new mongoose.Types.ObjectId();
        const mockJobId = new mongoose.Types.ObjectId();
        const futureShift = getFutureShiftToday();

        const fakeWorker = {
            _id: mockWorkerId,
            name: "Pooja Sharma",
            phone: "9876543210",
            workerBookingSlot: [{ jobCardId: mockJobId, status: "assigned" }],
            save: async function() { return this; }
        };

        const fakeJob = {
            _id: mockJobId,
            patientDetails: { name: "Suresh Gupta", phone: "9123456789" },
            perDayNurseCost: 1500,
            checkInTime: futureShift.date,
            workers: { assigned: mockWorkerId }
        };

        const fakeDuty = {
            _id: new mongoose.Types.ObjectId(),
            workerId: mockWorkerId,
            jobId: mockJobId,
            shiftDate: getISTDateComponents().dateStr,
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

        // First: Decline
        const reqNo = {
            body: {
                workerId: mockWorkerId.toString(),
                jobId: mockJobId.toString(),
                status: "DECLINED",
                reason: "Family emergency",
                source: "CALL_SCREEN"
            }
        };
        const resNo = mockResponse();
        await dutyConfirmationController.respondToDutyConfirmation(reqNo, resNo);

        assert.strictEqual(resNo.statusCode, 200);
        assert.strictEqual(resNo.jsonData.data.status, "DECLINED");
        assert.strictEqual(resNo.jsonData.data.needsReplacement, true);
        assert.strictEqual(resNo.jsonData.data.penalty.eligibleAmount, 3000);
        assert.strictEqual(resNo.jsonData.data.penalty.status, "PENDING_REVIEW");

        // Second: Change back to CONFIRMED before work hour starts
        const reqYes = {
            body: {
                workerId: mockWorkerId.toString(),
                jobId: mockJobId.toString(),
                status: "CONFIRMED",
                source: "HOME_CARD"
            }
        };
        const resYes = mockResponse();
        await dutyConfirmationController.respondToDutyConfirmation(reqYes, resYes);

        assert.strictEqual(resYes.statusCode, 200);
        assert.strictEqual(resYes.jsonData.data.status, "CONFIRMED");
        assert.strictEqual(resYes.jsonData.data.needsReplacement, false);
        assert.strictEqual(resYes.jsonData.data.penalty.status, "NONE");
        assert.strictEqual(resYes.jsonData.data.penalty.eligibleAmount, 0);

        Worker.findById = origWorkerFindById;
        JobCard.findById = origJobFindById;
        DutyConfirmation.findOne = origDutyFindOne;
    });

    await asyncTest("Updating response AFTER work hour starts is blocked (SHIFT_ALREADY_STARTED)", async () => {
        const nowIST = getISTDateComponents();
        // If test happens to run in first 1 minute of IST midnight (00:00), skip safely
        if (nowIST.hours === 0 && nowIST.minutes === 0) return;

        const mockWorkerId = new mongoose.Types.ObjectId();
        const mockJobId = new mongoose.Types.ObjectId();
        const pastShift = getPastShiftToday();

        const fakeWorker = { _id: mockWorkerId, name: "Worker A" };
        const fakeJob = {
            _id: mockJobId,
            patientDetails: { name: "Patient X" },
            checkInTime: pastShift.date,
            workers: { assigned: mockWorkerId }
        };

        const origWorkerFindById = Worker.findById;
        const origJobFindById = JobCard.findById;
        Worker.findById = async () => fakeWorker;
        JobCard.findById = async () => fakeJob;

        const req = {
            body: {
                workerId: mockWorkerId.toString(),
                jobId: mockJobId.toString(),
                status: "CONFIRMED",
                source: "HOME_CARD"
            }
        };
        const res = mockResponse();
        await dutyConfirmationController.respondToDutyConfirmation(req, res);

        assert.strictEqual(res.statusCode, 400);
        assert.strictEqual(res.jsonData.code, "SHIFT_ALREADY_STARTED");

        Worker.findById = origWorkerFindById;
        JobCard.findById = origJobFindById;
    });

    await asyncTest("Strictly rejects non-12hr service IDs on respondToDutyConfirmation", async () => {
        const mockWorkerId = new mongoose.Types.ObjectId();
        const mockJobId = new mongoose.Types.ObjectId();
        const mockServiceId = new mongoose.Types.ObjectId();
        const futureShift = getFutureShiftToday();

        const origWorkerFindById = Worker.findById;
        const origJobFindById = JobCard.findById;
        const origServiceFindById = Service.findById;

        Worker.findById = async () => ({ _id: mockWorkerId, name: "Worker B" });
        JobCard.findById = async () => ({
            _id: mockJobId,
            checkInTime: futureShift.date,
            workers: { assigned: mockWorkerId },
            serviceDetails: { service: mockServiceId }
        });
        Service.findById = () => ({ select: async () => ({ serviceType: "24 hour" }) });

        const req = {
            body: {
                workerId: mockWorkerId.toString(),
                jobId: mockJobId.toString(),
                status: "CONFIRMED"
            }
        };
        const res = mockResponse();
        await dutyConfirmationController.respondToDutyConfirmation(req, res);

        assert.strictEqual(res.statusCode, 400);
        assert(res.jsonData.message.includes("12-hour"));

        Worker.findById = origWorkerFindById;
        JobCard.findById = origJobFindById;
        Service.findById = origServiceFindById;
    });

    await asyncTest("getWorkerTodayDuties returns 12-hour shifts with canChange lock flag", async () => {
        const mockWorkerId = new mongoose.Types.ObjectId();
        const mockJobId = new mongoose.Types.ObjectId();
        const mockServiceId = new mongoose.Types.ObjectId();
        const futureShift = getFutureShiftToday();

        const origServiceFind = Service.find;
        const origJobFind = JobCard.find;
        const origDutyFindOne = DutyConfirmation.findOne;

        Service.find = () => ({ distinct: async () => [mockServiceId] });
        JobCard.find = () => ({
            populate: async () => [{
                _id: mockJobId,
                status: "assigned",
                serviceStart: new Date("2026-12-01T00:00:00.000+05:30"),
                checkInTime: futureShift.date,
                patientDetails: { name: "Ramesh Kumar", city: "Noida", address: "Sec 62" },
                serviceDetails: { service: { _id: mockServiceId, name: "Nurse 12hr", serviceType: "12 hour" } }
            }]
        });
        DutyConfirmation.findOne = async () => ({
            _id: new mongoose.Types.ObjectId(),
            status: "CONFIRMED",
            confirmedAt: new Date(),
            needsReplacement: false
        });

        const req = { params: { workerId: mockWorkerId.toString() } };
        const res = mockResponse();
        await dutyConfirmationController.getWorkerTodayDuties(req, res);

        assert.strictEqual(res.statusCode, 200);
        assert.strictEqual(res.jsonData.success, true);
        assert.strictEqual(res.jsonData.data.length, 1);
        assert.strictEqual(res.jsonData.data[0].status, "CONFIRMED");
        assert.strictEqual(res.jsonData.data[0].canChange, true);
        assert.strictEqual(res.jsonData.data[0].patientName, "Ramesh Kumar");

        Service.find = origServiceFind;
        JobCard.find = origJobFind;
        DutyConfirmation.findOne = origDutyFindOne;
    });

    await asyncTest("Scheduler emits Socket.IO duty_confirmation_call even when fcmToken is absent", async () => {
        const mockWorkerId = new mongoose.Types.ObjectId();
        const mockJobId = new mongoose.Types.ObjectId();
        const mockServiceId = new mongoose.Types.ObjectId();
        const now = new Date();
        // Exact T-60 shift in IST
        const tMinus60Start = new Date(now.getTime() + 60 * 60 * 1000);

        const emittedEvents = [];
        const origGetIo = socketUtils.getIo;
        const origServiceFind = Service.find;
        const origJobFind = JobCard.find;
        const origDutyFindOne = DutyConfirmation.findOne;
        const origDutyCreate = DutyConfirmation.create;

        socketUtils.getIo = () => ({
            to: (room) => ({
                emit: (event, payload) => emittedEvents.push({ room, event, payload })
            })
        });
        Service.find = () => ({ distinct: async () => [mockServiceId] });
        JobCard.find = () => ({
            populate: () => ({
                populate: async () => [{
                    _id: mockJobId,
                    status: "assigned",
                    serviceStart: new Date(now.getTime() - 24 * 60 * 60 * 1000),
                    checkInTime: tMinus60Start,
                    workers: {
                        assigned: { _id: mockWorkerId, name: "Socket Worker", fcmToken: "" }
                    },
                    patientDetails: { name: "Sita Devi" },
                    serviceDetails: { service: { _id: mockServiceId, name: "12hr Care", serviceType: "12 hour" } }
                }]
            })
        });
        DutyConfirmation.findOne = async () => null;
        DutyConfirmation.create = async (doc) => ({
            ...doc,
            _id: new mongoose.Types.ObjectId(),
            save: async function () { return this; }
        });

        try {
            await checkInReminderService.checkAndSendDutyReminders();
            const callEvt = emittedEvents.find(e => e.event === "duty_confirmation_call");
            assert(callEvt, "Should emit duty_confirmation_call over Socket.IO");
            assert.strictEqual(callEvt.room, mockWorkerId.toString());
            assert.strictEqual(callEvt.payload.jobId, mockJobId.toString());
            assert.strictEqual(callEvt.payload.callType, "duty_confirmation");
        } finally {
            socketUtils.getIo = origGetIo;
            Service.find = origServiceFind;
            JobCard.find = origJobFind;
            DutyConfirmation.findOne = origDutyFindOne;
            DutyConfirmation.create = origDutyCreate;
        }
    });

    await asyncTest("Scheduler repeats calls every 5 minutes while PENDING even after 4+ reminders", async () => {
        const mockWorkerId = new mongoose.Types.ObjectId();
        const mockJobId = new mongoose.Types.ObjectId();
        const mockServiceId = new mongoose.Types.ObjectId();
        const now = new Date();
        // Shift starts in 25 minutes; already sent 4 reminders, last one 5.1 minutes ago
        const shiftStart = new Date(now.getTime() + 25 * 60 * 1000);
        const lastSent = new Date(now.getTime() - 5.1 * 60 * 1000);

        const emittedEvents = [];
        const origGetIo = socketUtils.getIo;
        const origServiceFind = Service.find;
        const origJobFind = JobCard.find;
        const origDutyFindOne = DutyConfirmation.findOne;

        const existingDuty = {
            _id: new mongoose.Types.ObjectId(),
            workerId: mockWorkerId,
            jobId: mockJobId,
            shiftDate: getISTDateComponents(shiftStart).dateStr,
            scheduledStartTime: shiftStart,
            status: "PENDING",
            reminders: [
                { sentAt: new Date(lastSent.getTime() - 15 * 60 * 1000), reminderNumber: 1 },
                { sentAt: new Date(lastSent.getTime() - 10 * 60 * 1000), reminderNumber: 2 },
                { sentAt: new Date(lastSent.getTime() - 5 * 60 * 1000), reminderNumber: 3 },
                { sentAt: lastSent, reminderNumber: 4 }
            ],
            adminEscalated: false,
            save: async function () { return this; }
        };

        socketUtils.getIo = () => ({
            to: (room) => ({
                emit: (event, payload) => emittedEvents.push({ room, event, payload })
            })
        });
        Service.find = () => ({ distinct: async () => [mockServiceId] });
        JobCard.find = () => ({
            populate: () => ({
                populate: async () => [{
                    _id: mockJobId,
                    status: "assigned",
                    serviceStart: new Date(now.getTime() - 24 * 60 * 60 * 1000),
                    checkInTime: shiftStart,
                    workers: {
                        assigned: { _id: mockWorkerId, name: "Repeat Worker", fcmToken: "" }
                    },
                    patientDetails: { name: "Mohan Lal" },
                    serviceDetails: { service: { _id: mockServiceId, name: "12hr Care", serviceType: "12 hour" } }
                }]
            })
        });
        DutyConfirmation.findOne = async () => existingDuty;

        try {
            await checkInReminderService.checkAndSendDutyReminders();
            const callEvt = emittedEvents.find(e => e.event === "duty_confirmation_call");
            assert(callEvt, "Should emit 5th reminder call after 5 minutes while PENDING");
            assert.strictEqual(callEvt.payload.reminderNumber, "5");
            assert.strictEqual(existingDuty.reminders.length, 5);
        } finally {
            socketUtils.getIo = origGetIo;
            Service.find = origServiceFind;
            JobCard.find = origJobFind;
            DutyConfirmation.findOne = origDutyFindOne;
        }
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
            { path: "/worker/:workerId/today", method: "get" },
            { path: "/respond", method: "post" },
            { path: "/stats", method: "get" },
            { path: "/", method: "get" },
            { path: "/worker/:workerId", method: "get" },
            { path: "/:id/penalty", method: "post" },
            { path: "/:id/approve-penalty", method: "post" }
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
