import axios from 'axios';
import Admin from '../src/modals/adminModal';
import adminRepo from '../src/repository/adminrepository';
import leadcounterRepo from '../src/repository/leadcounterrepo';
import workerleadRepo from '../src/repository/workerleadRepo';
import workerRepository from '../src/repository/workerRepository';
import workerleadService from '../src/services/workerleadService';
import workerleadController from '../src/controllers/workerleadController';
import workerOnboardingHistoryRepository from '../src/repository/workerOnboardingHistoryRepository';
import { findAvailableStaffByCity } from '../src/utils/findHrID';

jest.mock('axios');

describe('City-based Worker Lead Assignment & Facebook Webhook Extraction', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('matches active staff partially and case-insensitively on managing_City', async () => {
    const leanMock = jest.fn().mockResolvedValue([
      { _id: 'staff-delhi', name: 'Delhi Staff', managing_City: ['Delhi'] },
      { _id: 'staff-ncr', name: 'NCR Staff', managing_City: ['Delhi NCR', 'Faridabad'] },
      { _id: 'staff-mumbai', name: 'Mumbai Staff', managing_City: ['Mumbai'] },
    ]);
    const sortMock = jest.fn().mockReturnValue({ lean: leanMock });
    const selectMock = jest.fn().mockReturnValue({ sort: sortMock });
    jest.spyOn(Admin, 'find').mockReturnValue({ select: selectMock } as never);

    const newDelhiMatches = await adminRepo.findActiveStaffByCity('New Delhi');
    expect(newDelhiMatches.map((s: { _id: string }) => s._id)).toEqual(['staff-delhi']);

    const delhiMatches = await adminRepo.findActiveStaffByCity('Delhi');
    expect(delhiMatches.map((s: { _id: string }) => s._id)).toEqual([
      'staff-delhi',
      'staff-ncr',
    ]);

    const faridabadMatches = await adminRepo.findActiveStaffByCity('faridabad');
    expect(faridabadMatches.map((s: { _id: string }) => s._id)).toEqual(['staff-ncr']);
  });

  it('uses round-robin when multiple staff match city and falls back to global round-robin on no match', async () => {
    jest
      .spyOn(adminRepo, 'findActiveStaffByCity')
      .mockResolvedValueOnce([
        { _id: 'staff-1', name: 'A', managing_City: ['Delhi'] },
        { _id: 'staff-2', name: 'B', managing_City: ['Delhi'] },
      ] as never)
      .mockResolvedValueOnce([] as never);

    jest.spyOn(leadcounterRepo, 'getNextCounter').mockResolvedValue({ counter: 3 } as never);
    jest.spyOn(adminRepo, 'findActiveStaff').mockResolvedValue(['global-1', 'global-2'] as never);

    const cityMatchPick = await findAvailableStaffByCity('delhi');
    expect(cityMatchPick).toBe('staff-2'); // 3 % 2 === 1

    const fallbackPick = await findAvailableStaffByCity('Unknown City');
    expect(fallbackPick).toBe('global-2'); // 3 % 2 === 1 from findnextAvailableStaff
  });

  it('assigns staff by lead city in createLead and sets activeRole="staff" for dashboard visibility', async () => {
    jest.spyOn(workerleadRepo, 'getLeadByFacebookLeadId').mockResolvedValue(null);
    jest.spyOn(workerleadRepo, 'getLeadByPhone').mockResolvedValue(null);
    jest.spyOn(workerRepository, 'findWorkerByPhone').mockResolvedValue(null);
    jest
      .spyOn(adminRepo, 'findActiveStaffByCity')
      .mockResolvedValue([{ _id: 'staff-fbd', name: 'FBD Staff', managing_City: ['Faridabad'] }] as never);
    const createSpy = jest
      .spyOn(workerleadRepo, 'createLead')
      .mockImplementation((async (payload: unknown) => payload) as never);
    const incSpy = jest.spyOn(leadcounterRepo, 'incrementCounter').mockResolvedValue({ counter: 1 } as never);
    const historySpy = jest
      .spyOn(workerOnboardingHistoryRepository, 'createWorkerOnboardingHistory')
      .mockResolvedValue({ _id: 'hist-1' } as never);

    const created = await workerleadService.createLead({
      name: 'Neelkanth Kapoor',
      phone: '+919599013182',
      currentCity: 'faridabad',
      workingCity: 'faridabad',
      source: 'FACEBOOK',
      facebookLeadId: '2172805793330915',
    });

    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        assignedStaff: 'staff-fbd',
        activeRole: 'staff',
        workingCity: 'faridabad',
      })
    );
    expect(incSpy).toHaveBeenCalledWith('staff');
    expect(historySpy).toHaveBeenCalled();
    expect(created.assignedStaff).toBe('staff-fbd');
  });

  it('extracts city from aap_kis_city_mein_job_karna_chahte_hain? in facebookLeadWebhook', async () => {
    (axios.get as jest.Mock).mockResolvedValue({
      data: {
        id: '1159080033585379',
        field_data: [
          { name: 'full_name', values: ['Vinay Yadavbansi'] },
          { name: 'aap_kis_city_mein_job_karna_chahte_hain?', values: ['delhi'] },
          { name: 'phone_number', values: ['+918298058318'] },
          { name: 'inbox_url' },
        ],
      },
    });

    const createLeadSpy = jest
      .spyOn(workerleadService, 'createLead')
      .mockResolvedValue({ _id: 'lead-1', assignedStaff: 'staff-delhi' } as never);

    const req = {
      body: {
        entry: [{ changes: [{ value: { leadgen_id: '1159080033585379' } }] }],
      },
    };
    const sendStatus = jest.fn();
    const res = { sendStatus };

    await workerleadController.facebookLeadWebhook(req as never, res as never);

    expect(createLeadSpy).toHaveBeenCalledWith({
      name: 'Vinay Yadavbansi',
      phone: '+918298058318',
      currentCity: 'delhi',
      workingCity: 'delhi',
      source: 'FACEBOOK',
      facebookLeadId: '1159080033585379',
    });
    expect(sendStatus).toHaveBeenCalledWith(200);
  });
});
