import workerOnboardingHistoryService from "../src/services/workerOnboardingHistoryService";
import workerOnboardingHistoryRepository from "../src/repository/workerOnboardingHistoryRepository";
import workerleadService from "../src/services/workerleadService";
import workerleadRepo from "../src/repository/workerleadRepo";
import workerRepository from "../src/repository/workerRepository";
import workerService from "../src/services/workerService";
import adminRepo from "../src/repository/adminrepository";
import leadcounterRepo from "../src/repository/leadcounterrepo";
import * as findHrID from "../src/utils/findHrID";
import { sendWorkerAppLinkWhatsapp } from "../src/utils/sendWorkerAppLinkWhatsapp";

jest.mock("../src/repository/workerOnboardingHistoryRepository");
jest.mock("../src/repository/workerleadRepo");
jest.mock("../src/repository/workerRepository");
jest.mock("../src/repository/adminrepository");
jest.mock("../src/repository/leadcounterrepo");
jest.mock("../src/utils/findHrID");
jest.mock("../src/utils/sendWorkerAppLinkWhatsapp", () => ({
    sendWorkerAppLinkWhatsapp: jest.fn().mockResolvedValue({
        sent: true,
        mode: "template",
        messageId: "wamid.default",
    }),
}));
jest.mock("../src/utils/triggerScheduleCallNotification", () =>
    jest.fn().mockResolvedValue(true)
);

describe("Phase 3: WorkerOnboardingHistoryService & WorkerLead History Hooks", () => {
    const mockHistoryRepo = jest.mocked(workerOnboardingHistoryRepository);
    const mockLeadRepo = jest.mocked(workerleadRepo);
    const mockWorkerRepo = jest.mocked(workerRepository);
    const mockAdminRepo = jest.mocked(adminRepo);
    const mockLeadCounterRepo = jest.mocked(leadcounterRepo);
    const mockFindHr = jest.mocked(findHrID);

    beforeEach(() => {
        jest.clearAllMocks();
        mockLeadRepo.getLeadById.mockReset();
        mockLeadRepo.updateLead.mockReset();
        mockWorkerRepo.findWorkerByPhone.mockReset();
        mockWorkerRepo.createWorker.mockReset();
        mockWorkerRepo.updateWorker.mockReset();
        mockHistoryRepo.createWorkerOnboardingHistory.mockReset();
        mockHistoryRepo.linkWorkerToLeadHistory.mockReset();
        mockHistoryRepo.createWorkerOnboardingHistory.mockResolvedValue({ _id: "hist-1" } as never);
        (sendWorkerAppLinkWhatsapp as jest.Mock).mockResolvedValue({
            sent: true,
            mode: "template",
            messageId: "wamid.default",
        });
    });

    it("sanitizes sentinel IDs and unknown roles when recording history", async () => {
        await workerOnboardingHistoryService.recordHistory({
            leadId: { _id: "675abc123456789012345678" },
            assignStaffId: "NO STAFF AVAILABLE",
            staffRole: "super_unknown",
            action: "LEAD_CREATED",
            fromStatus: "",
            toStatus: "APPLIED",
            workingCity: "  Delhi  ",
            remark: "  Initial entry  ",
        });

        expect(mockHistoryRepo.createWorkerOnboardingHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                leadId: "675abc123456789012345678",
                action: "LEAD_CREATED",
                fromStatus: "NONE",
                toStatus: "APPLIED",
                workingCity: "Delhi",
                remark: "Initial entry",
            })
        );

        const payload = mockHistoryRepo.createWorkerOnboardingHistory.mock.calls[0][0];
        expect(payload.assignStaffId).toBeUndefined();
        expect(payload.staffRole).toBeUndefined();
    });

    it("never throws when history persistence fails", async () => {
        const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
        mockHistoryRepo.createWorkerOnboardingHistory.mockRejectedValueOnce(new Error("DB down"));

        const result = await workerOnboardingHistoryService.recordHistory({
            leadId: "675abc123456789012345678",
            fromStatus: "APPLIED",
            toStatus: "call_attempt",
        });

        expect(result).toBeNull();
        expect(errSpy).toHaveBeenCalled();
        errSpy.mockRestore();
    });

    it("records CALL_ATTEMPT, READY_TO_WORK, and REASSIGNED (jrLabel) on updateWorkerStatus", async () => {
        const leadId = "675abc123456789012345601";
        const staffId = "675abc123456789012345602";
        const jrStaffId = "675abc123456789012345603";
        const hrId = "675abc123456789012345604";

        const baseLead = {
            _id: leadId,
            name: "Anita",
            phone: "9876543210",
            workingCity: "Noida",
            status: "APPLIED",
            callStatus: "PENDING",
            assignedStaff: { _id: staffId, name: "Staff One" },
            activeRole: "staff",
            statusHistory: [],
        };

        mockLeadRepo.getLeadById.mockResolvedValueOnce(baseLead as never);
        mockLeadRepo.updateLead.mockResolvedValueOnce({
            ...baseLead,
            status: "call_attempt",
            callStatus: "NOT_ANSWER",
        } as never);

        await workerleadService.updateWorkerStatus(
            leadId,
            { status: "call_attempt", callStatus: "NOT_ANSWER", remark: "Ringing" },
            { id: staffId, role: "staff" }
        );

        expect(mockHistoryRepo.createWorkerOnboardingHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                leadId,
                assignStaffId: staffId,
                staffRole: "staff",
                action: "CALL_ATTEMPT",
                fromStatus: "APPLIED",
                toStatus: "call_attempt",
                updateBy: staffId,
                remark: "Ringing",
                workingCity: "Noida",
            })
        );

        jest.clearAllMocks();
        mockHistoryRepo.createWorkerOnboardingHistory.mockResolvedValue({ _id: "hist-2" } as never);

        mockLeadRepo.getLeadById.mockResolvedValueOnce({
            ...baseLead,
            status: "call_attempt",
            callStatus: "NOT_ANSWER",
        } as never);
        mockFindHr.findNextAvailableJrStaff.mockResolvedValueOnce(jrStaffId);
        mockLeadCounterRepo.incrementCounter.mockResolvedValueOnce({ counter: 1 } as never);
        mockLeadRepo.updateLead.mockResolvedValueOnce({
            ...baseLead,
            status: "jrLabel",
            assignedJrStaff: jrStaffId,
            activeRole: "jrstaff",
        } as never);

        await workerleadService.updateWorkerStatus(
            leadId,
            { status: "jrLabel" },
            { id: staffId, role: "staff" }
        );

        expect(mockHistoryRepo.createWorkerOnboardingHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                leadId,
                assignStaffId: jrStaffId,
                staffRole: "jrstaff",
                action: "REASSIGNED",
                fromStatus: "call_attempt",
                toStatus: "jrLabel",
                updateBy: staffId,
            })
        );

        jest.clearAllMocks();
        mockHistoryRepo.createWorkerOnboardingHistory.mockResolvedValue({ _id: "hist-3" } as never);

        const createdWorkerId = "675abc123456789012345699";
        mockLeadRepo.getLeadById.mockResolvedValueOnce({
            ...baseLead,
            applyForPosition: "OTHER",
            experienceYears: 2,
            gender: "FEMALE",
            status: "call_attempt",
            callStatus: "CONNECT",
        } as never);
        mockAdminRepo.findHridbyStaffId.mockResolvedValueOnce({ _id: hrId } as never);
        mockLeadRepo.updateLead
            .mockResolvedValueOnce({
                ...baseLead,
                applyForPosition: "OTHER",
                experienceYears: 2,
                gender: "FEMALE",
                status: "READY_TO_WORK",
                callStatus: "CONNECT",
                assignedHr: hrId,
                activeRole: "hr",
            } as never)
            .mockResolvedValueOnce({
                ...baseLead,
                workerId: createdWorkerId,
                status: "READY_TO_WORK",
                callStatus: "CONNECT",
                assignedHr: hrId,
                activeRole: "hr",
            } as never)
            .mockResolvedValueOnce({
                ...baseLead,
                workerId: createdWorkerId,
                status: "READY_TO_WORK",
                callStatus: "CONNECT",
                assignedHr: hrId,
                activeRole: "hr",
                whatsappStatus: "SENT",
                whatsappMessageId: "wamid.default",
            } as never);
        mockWorkerRepo.findWorkerByPhone.mockResolvedValueOnce(null);
        mockWorkerRepo.createWorker.mockResolvedValueOnce({
            _id: createdWorkerId,
            name: "Anita",
            phone: "9876543210",
            ashindstaff: staffId,
            city: "Noida",
        } as never);

        const readyLead = await workerleadService.updateWorkerStatus(
            leadId,
            { status: "READY_TO_WORK", callStatus: "CONNECT" },
            { id: staffId, role: "staff" }
        );

        expect(readyLead.workerId).toBe(createdWorkerId);
        expect(readyLead.whatsappStatus).toBe("SENT");
        expect(mockWorkerRepo.createWorker).toHaveBeenCalledWith(
            expect.objectContaining({
                name: "Anita",
                phone: "9876543210",
                sourceOfRecruitment: "BYWORKERLEAD",
                applyingFor: "OTHERS",
                experience: 24,
                gender: "female",
                ashindstaff: staffId,
                workerleadId: leadId,
                fullWorkerApproved: false,
            })
        );
        expect(mockLeadRepo.updateLead).toHaveBeenCalledWith(leadId, { workerId: createdWorkerId });
        expect(mockLeadRepo.updateLead).toHaveBeenCalledWith(
            leadId,
            expect.objectContaining({
                whatsappStatus: "SENT",
                whatsappMessageId: "wamid.default",
                whatsappLastError: "",
                whatsappSentAt: expect.any(Date),
            })
        );
        expect(mockHistoryRepo.linkWorkerToLeadHistory).toHaveBeenCalledWith(leadId, createdWorkerId);
        expect(mockHistoryRepo.createWorkerOnboardingHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                leadId,
                assignStaffId: hrId,
                staffRole: "hr",
                action: "READY_TO_WORK",
                fromStatus: "call_attempt",
                toStatus: "READY_TO_WORK",
                updateBy: staffId,
            })
        );
        expect(mockHistoryRepo.createWorkerOnboardingHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                leadId,
                workerId: createdWorkerId,
                action: "WORKER_CREATED",
                updateBy: staffId,
            })
        );
        expect(mockHistoryRepo.createWorkerOnboardingHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                leadId,
                workerId: createdWorkerId,
                action: "WHATSAPP_SENT",
                updateBy: staffId,
            })
        );
    });

    it("tracks WHATSAPP_FAILED and supports retryWorkerAppLinkWhatsapp", async () => {
        const leadId = "675abc123456789012345801";
        const staffId = "675abc123456789012345802";
        const workerId = "675abc123456789012345803";

        // 1. Initial failed attempt
        (sendWorkerAppLinkWhatsapp as jest.Mock).mockResolvedValueOnce({
            sent: false,
            mode: "failed",
            error: "Recipient not on WhatsApp",
        });

        mockLeadRepo.getLeadById.mockResolvedValueOnce({
            _id: leadId,
            name: "Kiran",
            phone: "9876543210",
            status: "READY_TO_WORK",
            workerId,
            assignedStaff: staffId,
            activeRole: "staff",
            whatsappRetryCount: 0,
        } as never);
        mockLeadRepo.updateLead.mockResolvedValueOnce({
            _id: leadId,
            name: "Kiran",
            phone: "9876543210",
            status: "READY_TO_WORK",
            workerId,
            whatsappStatus: "FAILED",
            whatsappLastError: "Recipient not on WhatsApp",
            whatsappRetryCount: 1,
        } as never);

        const firstRetry = await workerleadService.retryWorkerAppLinkWhatsapp(leadId, {
            id: staffId,
            role: "staff",
        });

        expect(firstRetry.whatsapp).toEqual({
            sent: false,
            mode: "failed",
            messageId: null,
            error: "Recipient not on WhatsApp",
        });
        expect(mockLeadRepo.updateLead).toHaveBeenCalledWith(
            leadId,
            expect.objectContaining({
                whatsappStatus: "FAILED",
                whatsappLastError: "Recipient not on WhatsApp",
                whatsappRetryCount: 1,
            })
        );
        expect(mockHistoryRepo.createWorkerOnboardingHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                leadId,
                workerId,
                action: "WHATSAPP_FAILED",
                remark: "Retry failed: Recipient not on WhatsApp",
            })
        );

        // 2. Subsequent retry succeeds
        (sendWorkerAppLinkWhatsapp as jest.Mock).mockResolvedValueOnce({
            sent: true,
            mode: "text",
            messageId: "wamid.retry.99",
        });

        mockLeadRepo.getLeadById.mockResolvedValueOnce({
            _id: leadId,
            name: "Kiran",
            phone: "9876543210",
            status: "READY_TO_WORK",
            workerId,
            assignedStaff: staffId,
            activeRole: "staff",
            whatsappRetryCount: 1,
        } as never);
        mockLeadRepo.updateLead.mockResolvedValueOnce({
            _id: leadId,
            status: "READY_TO_WORK",
            workerId,
            whatsappStatus: "SENT",
            whatsappMessageId: "wamid.retry.99",
            whatsappRetryCount: 2,
        } as never);

        const secondRetry = await workerleadService.retryWorkerAppLinkWhatsapp(leadId, {
            id: staffId,
            role: "staff",
        });

        expect(secondRetry.whatsapp).toEqual({
            sent: true,
            mode: "text",
            messageId: "wamid.retry.99",
            error: null,
        });
        expect(mockLeadRepo.updateLead).toHaveBeenCalledWith(
            leadId,
            expect.objectContaining({
                whatsappStatus: "SENT",
                whatsappMessageId: "wamid.retry.99",
                whatsappLastError: "",
                whatsappRetryCount: 2,
            })
        );
        expect(mockHistoryRepo.createWorkerOnboardingHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                leadId,
                workerId,
                action: "WHATSAPP_SENT",
            })
        );

        // 3. Rejects non-READY_TO_WORK lead
        mockLeadRepo.getLeadById.mockResolvedValueOnce({
            _id: leadId,
            status: "APPLIED",
        } as never);
        await expect(
            workerleadService.retryWorkerAppLinkWhatsapp(leadId, { id: staffId, role: "staff" })
        ).rejects.toThrow("Lead must be READY_TO_WORK before sending Partner App link");
    });

    it("createPartialProfileFromLead is idempotent when worker already exists and links missing fields", async () => {
        const existingWorkerId = "675abc123456789012345701";
        const leadId = "675abc123456789012345702";
        const staffId = "675abc123456789012345703";

        mockWorkerRepo.findWorkerByPhone.mockResolvedValueOnce({
            _id: existingWorkerId,
            name: "Existing Partner",
            phone: "9876543210",
            workerleadId: null,
            ashindstaff: null,
        } as never);
        mockWorkerRepo.updateWorker.mockResolvedValueOnce({
            _id: existingWorkerId,
            name: "Existing Partner",
            phone: "9876543210",
            workerleadId: leadId,
            ashindstaff: staffId,
        } as never);

        const result = await workerService.createPartialProfileFromLead({
            name: "Existing Partner",
            phone: "+91 9876543210",
            sourceOfRecruitment: "BYWORKERLEAD",
            workerleadId: leadId,
            ashindstaff: staffId,
        });

        expect(result.success).toBe(true);
        expect(result.alreadyExists).toBe(true);
        expect(mockWorkerRepo.createWorker).not.toHaveBeenCalled();
        expect(mockWorkerRepo.updateWorker).toHaveBeenCalledWith(existingWorkerId, {
            workerleadId: leadId,
            ashindstaff: staffId,
        });
    });

    it("records CALL_SCHEDULED on schedulecall and uses combined timeline when workerId exists", async () => {
        const leadId = "675abc123456789012345610";
        const staffId = "675abc123456789012345611";
        const workerId = "675abc123456789012345612";
        const tomorrow = new Date(Date.now() + 24 * 3600_000);
        tomorrow.setUTCHours(5, 30, 0, 0); // 11:00 AM IST
        const futureDate = tomorrow.toISOString();

        mockLeadRepo.getLeadById.mockResolvedValueOnce({
            _id: leadId,
            name: "Ravi",
            phone: "9876543210",
            status: "APPLIED",
            workingCity: "Delhi",
            assignedStaff: staffId,
            activeRole: "staff",
        } as never);
        mockLeadRepo.updateLead.mockResolvedValueOnce({
            _id: leadId,
            name: "Ravi",
            phone: "9876543210",
            status: "SCHEDULED",
            callStatus: "CONNECT",
            workingCity: "Delhi",
            assignedStaff: staffId,
            activeRole: "staff",
            scheduledCallDateAndTime: new Date(futureDate),
        } as never);

        await workerleadService.schedulecall(leadId, futureDate, null, "Callback evening", staffId);

        expect(mockHistoryRepo.createWorkerOnboardingHistory).toHaveBeenCalledWith(
            expect.objectContaining({
                leadId,
                assignStaffId: staffId,
                action: "CALL_SCHEDULED",
                fromStatus: "APPLIED",
                toStatus: "SCHEDULED",
                updateBy: staffId,
                remark: "Callback evening",
                workingCity: "Delhi",
            })
        );

        mockLeadRepo.getLeadById.mockResolvedValueOnce({ _id: leadId, workerId } as never);
        mockHistoryRepo.getCombinedTimeline.mockResolvedValueOnce([{ _id: "h1" }] as never);

        const timeline = await workerleadService.getLeadOnboardingHistory(leadId);
        expect(mockHistoryRepo.getCombinedTimeline).toHaveBeenCalledWith({ leadId, workerId });
        expect(timeline).toEqual([{ _id: "h1" }]);
    });
});
