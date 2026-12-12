import trackerService, { toISTDateString } from '../src/services/jobCardStaffTrackerService';
import trackerRepo from '../src/repository/jobCardStaffTrackerRepository';
import AdminModel from '../src/modals/adminModal';
import { sendBackupStaffWhatsapp } from '../src/utils/sendBackupStaffWhatsapp';

jest.mock('../src/repository/jobCardStaffTrackerRepository', () => ({
  find12HourJobCards: jest.fn(),
  findJobCardByIdForTracker: jest.fn(),
  findTrackersByJobIdsAndDate: jest.fn(),
  findTrackersByJobCardId: jest.fn(),
  upsertTrackerRecord: jest.fn(),
  updateWhatsappStatusById: jest.fn(),
}));

jest.mock('../src/modals/adminModal', () => ({
  findById: jest.fn(),
}));

jest.mock('../src/utils/sendBackupStaffWhatsapp', () => ({
  sendBackupStaffWhatsapp: jest.fn(),
}));

describe('JobCardStaffTracker Service (12hr only)', () => {
  const validJobId = '65f0a1b2c3d4e5f6a7b8c001';
  const validAdminId = '65f0a1b2c3d4e5f6a7b8c002';
  const validWorkerId = '65f0a1b2c3d4e5f6a7b8c003';
  const todayStr = toISTDateString(new Date());

  const mock12HrJob = {
    _id: validJobId,
    patientDetails: {
      name: 'Ramesh Verma',
      phone: '9876543210',
      address: 'Sector 62',
      city: 'Noida',
    },
    serviceStart: new Date('2026-11-01T00:00:00.000Z'),
    serviceDetails: { timing: '12hr' },
    workers: { assigned: { _id: validWorkerId, name: 'Suman Devi' } },
    status: 'ongoing',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (AdminModel.findById as jest.Mock).mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({ _id: validAdminId, name: 'Raj Mishra' }),
      }),
    });
  });

  it('lists active 12hr JobCards with minimal fields and today status', async () => {
    (trackerRepo.find12HourJobCards as jest.Mock).mockResolvedValue({
      jobCards: [mock12HrJob],
      totalCount: 1,
      page: 1,
      totalPages: 1,
    });
    (trackerRepo.findTrackersByJobIdsAndDate as jest.Mock).mockResolvedValue([
      { jobCardId: validJobId, date: todayStr, staffStatus: 'present' },
    ]);

    const res = await trackerService.get12HourJobCardsService({ page: 1, limit: 20 });

    expect(res.jobs).toHaveLength(1);
    expect(res.jobs[0]).toMatchObject({
      jobCardId: validJobId,
      name: 'Ramesh Verma',
      phone: '9876543210',
      address: 'Sector 62, Noida',
      assignedWorkerName: 'Suman Devi',
      todayStatus: 'present',
    });
  });

  it('accepts JobCards identified as 12 hour via populated Service.serviceType even when serviceDetails.timing is empty', async () => {
    const serviceOnly12HrJob = {
      ...mock12HrJob,
      serviceDetails: {
        service: { _id: '65f0a1b2c3d4e5f6a7b8c099', serviceType: '12 hour', name: '12 Hr GDA Care' },
      },
    };
    (trackerRepo.findJobCardByIdForTracker as jest.Mock).mockResolvedValue(serviceOnly12HrJob);
    (trackerRepo.findTrackersByJobCardId as jest.Mock).mockResolvedValue([]);

    const res = await trackerService.getJobCardTrackingCalendarService(validJobId);
    expect(res.jobCard.jobCardId).toBe(validJobId);
    expect(res.jobCard.shiftTiming).toBe('12 hour');
  });

  it('rejects 24hr JobCards when fetching tracking calendar', async () => {
    (trackerRepo.findJobCardByIdForTracker as jest.Mock).mockResolvedValue({
      ...mock12HrJob,
      serviceDetails: { timing: '24hr' },
    });

    await expect(trackerService.getJobCardTrackingCalendarService(validJobId)).rejects.toThrow(
      'only supports 12-hour JobCards'
    );
  });

  it('marks present with isAssignedStaffPresent=true and does not trigger WhatsApp', async () => {
    (trackerRepo.findJobCardByIdForTracker as jest.Mock).mockResolvedValue(mock12HrJob);
    (trackerRepo.upsertTrackerRecord as jest.Mock).mockImplementation(async (_id, date, data) => ({
      _id: 'tracker1',
      jobCardId: validJobId,
      date,
      ...data,
    }));

    const res = await trackerService.markJobCardStaffStatusService({
      jobCardId: validJobId,
      date: todayStr,
      staffStatus: 'present',
      adminId: validAdminId,
    });

    expect(res.tracker.staffStatus).toBe('present');
    expect(res.tracker.isAssignedStaffPresent).toBe(true);
    expect(res.tracker.staffName).toBe('Suman Devi');
    expect(res.tracker.markedByName).toBe('Raj Mishra');
    expect(sendBackupStaffWhatsapp).not.toHaveBeenCalled();
  });

  it('requires backupStaffName on backup, saves record, and sends WhatsApp to client', async () => {
    (trackerRepo.findJobCardByIdForTracker as jest.Mock).mockResolvedValue(mock12HrJob);

    await expect(
      trackerService.markJobCardStaffStatusService({
        jobCardId: validJobId,
        date: todayStr,
        staffStatus: 'backup',
        adminId: validAdminId,
      })
    ).rejects.toThrow('Backup staff name is required');

    (trackerRepo.upsertTrackerRecord as jest.Mock).mockImplementation(async (_id, date, data) => ({
      _id: 'tracker2',
      jobCardId: validJobId,
      date,
      ...data,
    }));
    (sendBackupStaffWhatsapp as jest.Mock).mockResolvedValue({ sent: true, mode: 'template' });
    (trackerRepo.updateWhatsappStatusById as jest.Mock).mockImplementation(async (_id, sent) => ({
      _id: 'tracker2',
      jobCardId: validJobId,
      date: todayStr,
      staffStatus: 'backup',
      staffName: 'Pooja Sharma',
      isAssignedStaffPresent: false,
      markedByName: 'Raj Mishra',
      whatsappNotified: sent,
    }));

    const res = await trackerService.markJobCardStaffStatusService({
      jobCardId: validJobId,
      date: todayStr,
      staffStatus: 'backup',
      backupStaffName: 'Pooja Sharma',
      adminId: validAdminId,
    });

    expect(sendBackupStaffWhatsapp).toHaveBeenCalledWith({
      clientPhone: '9876543210',
      clientName: 'Ramesh Verma',
      backupStaffName: 'Pooja Sharma',
      date: todayStr,
    });
    expect(res.tracker.staffName).toBe('Pooja Sharma');
    expect(res.tracker.isAssignedStaffPresent).toBe(false);
    expect(res.tracker.whatsappNotified).toBe(true);
  });

  it('rejects marking dates before serviceStart or in the future', async () => {
    (trackerRepo.findJobCardByIdForTracker as jest.Mock).mockResolvedValue(mock12HrJob);

    await expect(
      trackerService.markJobCardStaffStatusService({
        jobCardId: validJobId,
        date: '2026-10-15',
        staffStatus: 'present',
        adminId: validAdminId,
      })
    ).rejects.toThrow('before JobCard start date');

    const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const futureStr = toISTDateString(tomorrow);
    await expect(
      trackerService.markJobCardStaffStatusService({
        jobCardId: validJobId,
        date: futureStr,
        staffStatus: 'present',
        adminId: validAdminId,
      })
    ).rejects.toThrow('future date');
  });

  it('stores manual staffCheckInTime string for present/backup and clears it for absent', async () => {
    (trackerRepo.findJobCardByIdForTracker as jest.Mock).mockResolvedValue(mock12HrJob);
    (trackerRepo.upsertTrackerRecord as jest.Mock).mockImplementation(async (_id, date, data) => ({
      _id: 'tracker-ci',
      jobCardId: validJobId,
      date,
      ...data,
    }));

    const resPresent = await trackerService.markJobCardStaffStatusService({
      jobCardId: validJobId,
      date: todayStr,
      staffStatus: 'present',
      staffCheckInTime: '  08:15 AM  ',
      adminId: validAdminId,
    });

    expect(resPresent.tracker.staffCheckInTime).toBe('08:15 AM');

    (sendBackupStaffWhatsapp as jest.Mock).mockResolvedValue({ sent: true, mode: 'text' });
    (trackerRepo.updateWhatsappStatusById as jest.Mock).mockImplementation(async (_id, sent) => ({
      _id: 'tracker-ci',
      jobCardId: validJobId,
      date: todayStr,
      staffStatus: 'backup',
      staffName: 'Backup Rani',
      isAssignedStaffPresent: false,
      staffCheckInTime: '08:30 PM',
      whatsappNotified: sent,
    }));

    const resBackup = await trackerService.markJobCardStaffStatusService({
      jobCardId: validJobId,
      date: todayStr,
      staffStatus: 'backup',
      backupStaffName: 'Backup Rani',
      staffCheckInTime: '08:30 PM',
      adminId: validAdminId,
    });
    expect(resBackup.tracker.staffCheckInTime).toBe('08:30 PM');

    const resAbsent = await trackerService.markJobCardStaffStatusService({
      jobCardId: validJobId,
      date: todayStr,
      staffStatus: 'absent',
      staffCheckInTime: '08:15 AM',
      adminId: validAdminId,
    });
    expect(resAbsent.tracker.staffCheckInTime).toBe('');
  });

  it('forwards shift filter and resolves preferredShift and shiftPeriod (day/night)', async () => {
    const dayJob = { ...mock12HrJob, preferredShift: 'Day :08 am to 8pm' };
    const nightJob = {
      ...mock12HrJob,
      _id: '65f0a1b2c3d4e5f6a7b8c009',
      preferredShift: 'Night :08 pm to 8am',
    };

    (trackerRepo.find12HourJobCards as jest.Mock).mockResolvedValue({
      jobCards: [dayJob, nightJob],
      totalCount: 2,
      page: 1,
      totalPages: 1,
    });
    (trackerRepo.findTrackersByJobIdsAndDate as jest.Mock).mockResolvedValue([]);

    const res = await trackerService.get12HourJobCardsService({
      page: 1,
      limit: 20,
      shift: 'day',
    });

    expect(trackerRepo.find12HourJobCards).toHaveBeenCalledWith({
      page: 1,
      limit: 20,
      shift: 'day',
    });
    expect(res.jobs[0].preferredShift).toBe('Day :08 am to 8pm');
    expect(res.jobs[0].shiftPeriod).toBe('day');
    expect(res.jobs[1].preferredShift).toBe('Night :08 pm to 8am');
    expect(res.jobs[1].shiftPeriod).toBe('night');
  });
});
