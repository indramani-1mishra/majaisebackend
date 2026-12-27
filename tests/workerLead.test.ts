import { createLead } from "../src/services/workerleadService";

import * as workerleadRepo from '../src/repository/workerleadRepo';
import * as workerRepository from '../src/repository/workerRepository';
import * as findHrID from '../src/utils/findHrID';
import * as leadcounterRepo from '../src/repository/leadcounterrepo';
import * as workerOnboardingHistoryRepository from '../src/repository/workerOnboardingHistoryRepository';

jest.mock('../src/repository/workerleadRepo');
jest.mock('../src/repository/workerRepository');
jest.mock('../src/utils/findHrID');
jest.mock('../src/repository/leadcounterrepo');
jest.mock('../src/repository/workerOnboardingHistoryRepository');

describe("workerLead Phase 2 (Duplicate Detection, Normalization & Linking)", () => {
    const MockWorkerLeadRepo = jest.mocked(workerleadRepo);
    const MockWorkerRepository = jest.mocked(workerRepository);
    const MockFindHrID = jest.mocked(findHrID);
    const MockLeadCounterRepo = jest.mocked(leadcounterRepo);
    const MockHistoryRepo = jest.mocked(workerOnboardingHistoryRepository);

    afterEach(() => {
        jest.clearAllMocks();
    });

    const fixedDate = new Date("2026-12-20T10:00:00.000Z");

    const mockleaddata = {
        _id: "675abc123456789012345678",
        name: "Rahul",
        phone: "9876543210",
        applyForPosition: "GDA",
        currentCity: "Noida",
        workingCity: "Delhi",
        source: "Facebook",
        assignedStaff: "675abc123456789012345677",
        facebookLeadId: "FB123456",
        phoneVerified: false,
        experienceType: "EXPERIENCED",
        experienceYears: 2,
        gender: "MALE",
        status: "APPLIED",
        callStatus: "PENDING",
        remark: "",
        againAplied: false,
        applyHightory: [],
        statusHistory: [],
        createdAt: fixedDate,
        updatedAt: fixedDate,
    };

    test("normalizes +91 / formatted phone and creates a new lead when no duplicate exists", async () => {
        MockWorkerLeadRepo.getLeadByFacebookLeadId.mockResolvedValue(null);
        MockWorkerLeadRepo.getLeadByPhone.mockResolvedValue(null);
        MockWorkerRepository.findWorkerByPhone.mockResolvedValue(null);
        MockFindHrID.findAvailableStaffByCity.mockResolvedValue('675abc123456789012345677');
        MockLeadCounterRepo.incrementCounter.mockResolvedValue({ counter: 1 } as never);
        MockWorkerLeadRepo.createLead.mockResolvedValue(mockleaddata as never);

        const res = await createLead({
            name: "Rahul",
            phone: "+91 98765-43210",
            applyForPosition: "GDA",
            currentCity: "Noida",
            workingCity: "Delhi",
        });

        expect(res).toEqual(mockleaddata);
        expect(MockWorkerLeadRepo.getLeadByFacebookLeadId).not.toHaveBeenCalled();
        expect(MockWorkerLeadRepo.getLeadByPhone).toHaveBeenCalledWith('9876543210');
        expect(MockWorkerRepository.findWorkerByPhone).toHaveBeenCalledWith('9876543210');
        expect(MockFindHrID.findAvailableStaffByCity).toHaveBeenLastCalledWith('Delhi');
        expect(MockWorkerLeadRepo.createLead).toHaveBeenCalledWith({
            name: "Rahul",
            phone: "9876543210",
            applyForPosition: "GDA",
            currentCity: "Noida",
            workingCity: "Delhi",
            assignedStaff: "675abc123456789012345677",
            assignedStaffAt: expect.any(Date),
            activeRole: "staff",
        });
        expect(MockLeadCounterRepo.incrementCounter).toHaveBeenCalledWith('staff');
        expect(MockHistoryRepo.createWorkerOnboardingHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "LEAD_CREATED",
                fromStatus: "NONE",
                toStatus: "APPLIED",
                workingCity: "Delhi",
            })
        );
        expect(MockHistoryRepo.createWorkerOnboardingHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "STAFF_ASSIGNED",
                assignStaffId: "675abc123456789012345677",
                staffRole: "staff",
                workingCity: "Delhi",
            })
        );
    });

    test("updates existing WorkerLead by _id and links unlinked Worker when phone matches", async () => {
        const updatedLead = {
            ...mockleaddata,
            workerId: "worker-1",
            againAplied: true,
            applyHightory: [{ againAplied: true, againApplieadAt: fixedDate }],
        };

        MockWorkerLeadRepo.getLeadByPhone.mockResolvedValue(mockleaddata as never);
        MockWorkerRepository.findWorkerByPhone.mockResolvedValue({ _id: "worker-1" } as never);
        MockWorkerLeadRepo.updateLead.mockResolvedValue(updatedLead as never);
        MockWorkerRepository.updateWorker.mockResolvedValue({ _id: "worker-1", workerleadId: mockleaddata._id } as never);

        const res = await createLead({
            name: "Rahul",
            phone: "+919876543210",
            applyForPosition: "GDA",
            currentCity: "Noida",
            workingCity: "Delhi",
        });

        expect(res).toEqual(updatedLead);
        expect(MockFindHrID.findAvailableStaffByCity).not.toHaveBeenCalled();
        expect(MockLeadCounterRepo.incrementCounter).not.toHaveBeenCalled();
        expect(MockWorkerLeadRepo.updateLead).toHaveBeenCalledWith(mockleaddata._id, {
            name: "Rahul",
            phone: "9876543210",
            applyForPosition: "GDA",
            currentCity: "Noida",
            workingCity: "Delhi",
            workerId: "worker-1",
            againAplied: true,
            applyHightory: [{ againAplied: true, againApplieadAt: expect.any(Date) }],
        });
        expect(MockWorkerRepository.updateWorker).toHaveBeenCalledWith("worker-1", {
            workerleadId: mockleaddata._id,
        });
        expect(MockHistoryRepo.createWorkerOnboardingHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                action: "REAPPLIED",
                leadId: mockleaddata._id,
                workerId: "worker-1",
                workingCity: "Delhi",
            })
        );
    });

    test("handles existing facebookLeadId even when submitted phone is new", async () => {
        const priorHistory = [{ againAplied: true, againApplieadAt: fixedDate }];
        const existingFbLead = {
            ...mockleaddata,
            phone: "9000000001",
            applyHightory: priorHistory,
        };
        const updatedLead = {
            ...existingFbLead,
            phone: "9876543210",
            againAplied: true,
            applyHightory: [...priorHistory, { againAplied: true, againApplieadAt: fixedDate }],
        };

        MockWorkerLeadRepo.getLeadByFacebookLeadId.mockResolvedValue(existingFbLead as never);
        MockWorkerLeadRepo.getLeadByPhone.mockResolvedValue(null);
        MockWorkerRepository.findWorkerByPhone.mockResolvedValue(null);
        MockWorkerLeadRepo.updateLead.mockResolvedValue(updatedLead as never);

        const res = await createLead({
            name: "Rahul",
            phone: "9876543210",
            facebookLeadId: "FB123456",
            workingCity: "Delhi",
        });

        expect(res).toEqual(updatedLead);
        expect(MockWorkerLeadRepo.getLeadByFacebookLeadId).toHaveBeenCalledWith("FB123456");
        expect(MockWorkerLeadRepo.updateLead).toHaveBeenCalledWith(existingFbLead._id, {
            name: "Rahul",
            phone: "9876543210",
            facebookLeadId: "FB123456",
            workingCity: "Delhi",
            againAplied: true,
            applyHightory: [
                ...priorHistory,
                { againAplied: true, againApplieadAt: expect.any(Date) },
            ],
        });
    });

    test("creates and bidirectionally links WorkerLead when candidate exists in Worker only", async () => {
        const createdLinkedLead = {
            ...mockleaddata,
            _id: "new-lead-99",
            workerId: "worker-only-1",
            againAplied: true,
        };

        MockWorkerLeadRepo.getLeadByPhone.mockResolvedValue(null);
        MockWorkerRepository.findWorkerByPhone.mockResolvedValue({
            _id: "worker-only-1",
            phone: "9876543210",
            ashindstaff: null,
            workerleadId: null,
        } as never);
        MockFindHrID.findAvailableStaffByCity.mockResolvedValue("staff-delhi-1");
        MockWorkerLeadRepo.createLead.mockResolvedValue(createdLinkedLead as never);
        MockLeadCounterRepo.incrementCounter.mockResolvedValue({ counter: 2 } as never);
        MockWorkerRepository.updateWorker.mockResolvedValue({ _id: "worker-only-1" } as never);

        const res = await createLead({
            name: "Rahul",
            phone: "+919876543210",
            workingCity: "Delhi",
        });

        expect(res).toEqual(createdLinkedLead);
        expect(MockWorkerLeadRepo.updateLead).not.toHaveBeenCalled();
        expect(MockWorkerLeadRepo.updateLeadByPhone).not.toHaveBeenCalled();
        expect(MockWorkerLeadRepo.createLead).toHaveBeenCalledWith({
            name: "Rahul",
            phone: "9876543210",
            workingCity: "Delhi",
            workerId: "worker-only-1",
            againAplied: true,
            applyHightory: [{ againAplied: true, againApplieadAt: expect.any(Date) }],
            assignedStaff: "staff-delhi-1",
            assignedStaffAt: expect.any(Date),
            activeRole: "staff",
        });
        expect(MockLeadCounterRepo.incrementCounter).toHaveBeenCalledWith("staff");
        expect(MockWorkerRepository.updateWorker).toHaveBeenCalledWith("worker-only-1", {
            workerleadId: "new-lead-99",
            ashindstaff: "staff-delhi-1",
        });
    });

    test("validates missing/short phones and skips counter when NO STAFF AVAILABLE", async () => {
        await expect(createLead({ name: "Rahul" })).rejects.toThrow("Phone number is required");
        await expect(createLead({ name: "Rahul", phone: "12345" })).rejects.toThrow(
            "Valid 10-digit phone number is required"
        );

        MockWorkerLeadRepo.getLeadByPhone.mockResolvedValue(null);
        MockWorkerRepository.findWorkerByPhone.mockResolvedValue(null);
        MockFindHrID.findAvailableStaffByCity.mockResolvedValue("NO STAFF AVAILABLE");
        MockWorkerLeadRepo.createLead.mockResolvedValue(mockleaddata as never);

        await createLead({
            name: "Rahul",
            phone: "9876543210",
            currentCity: "Noida",
        });

        expect(MockFindHrID.findAvailableStaffByCity).toHaveBeenCalledWith("Noida");
        expect(MockWorkerLeadRepo.createLead).toHaveBeenCalledWith({
            name: "Rahul",
            phone: "9876543210",
            currentCity: "Noida",
        });
        expect(MockLeadCounterRepo.incrementCounter).not.toHaveBeenCalled();
    });
});
