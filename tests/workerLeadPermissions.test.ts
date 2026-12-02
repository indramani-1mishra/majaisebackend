import { isAnyPermission, hasUserPermission } from '../src/middleware/authmiddleware';
import AdminPermissionModel from '../src/modals/AdminPermissionModel';
import workerleadController from '../src/controllers/workerleadController';
import workerleadRepo from '../src/repository/workerleadRepo';

jest.mock('../src/repository/workerleadRepo', () => ({
  findLeadsByStatus: jest.fn(),
  findScheduledLeads: jest.fn(),
}));

describe('HR Permissions: Staff Performance & Temporary All-Leads Access', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('allows HR with admin.view or workerLead.performance to access staff performance routes, but blocks plain workerLead.view', () => {
    const middleware = isAnyPermission([
      { module: 'admin', action: 'view' },
      { module: 'workerLead', action: 'performance' },
    ]);

    const nextAllowedAdminView = jest.fn();
    const res1: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    middleware(
      { user: { role: 'hr', permission: [{ module: 'admin', actions: ['view'] }] } },
      res1,
      nextAllowedAdminView
    );
    expect(nextAllowedAdminView).toHaveBeenCalledTimes(1);

    const nextAllowedPerf = jest.fn();
    const res2: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    middleware(
      { user: { role: 'hr', permission: [{ module: 'workerLead', actions: ['performance'] }] } },
      res2,
      nextAllowedPerf
    );
    expect(nextAllowedPerf).toHaveBeenCalledTimes(1);

    const nextBlocked = jest.fn();
    const res3: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    middleware(
      { user: { role: 'hr', permission: [{ module: 'workerLead', actions: ['view'] }] } },
      res3,
      nextBlocked
    );
    expect(nextBlocked).not.toHaveBeenCalled();
    expect(res3.status).toHaveBeenCalledWith(403);
  });

  it('validates allLeads, performance, and export actions in AdminPermissionModel enum', () => {
    const doc = new AdminPermissionModel({
      adminId: '65f0a1b2c3d4e5f6a7b8c9d1',
      permissions: [
        { module: 'admin', actions: ['view'] },
        { module: 'workerLead', actions: ['view', 'allLeads', 'performance'] },
        { module: 'invoice', actions: ['view', 'export'] },
      ],
    });

    const validationError = doc.validateSync();
    expect(validationError).toBeUndefined();
  });

  it('shows all leads & all statuses to HR when workerLead.allLeads is granted, and reverts immediately when removed', async () => {
    (workerleadRepo.findLeadsByStatus as jest.Mock).mockResolvedValue({
      leads: [{ _id: 'lead1', status: 'APPLIED' }],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
      countbystatus: [{ _id: 'APPLIED', count: 1 }],
    });

    const hrId = '65f0a1b2c3d4e5f6a7b8c9d1';

    // 1. HR WITH allLeads permission -> sees APPLIED & all leads
    const reqWithAllLeads: any = {
      user: {
        id: hrId,
        role: 'hr',
        permission: [{ module: 'workerLead', actions: ['view', 'allLeads'] }],
      },
      query: { status: 'APPLIED', page: 1, limit: 10 },
    };
    const resWithAllLeads: any = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    await workerleadController.getWorkerLeadsbyRole(reqWithAllLeads, resWithAllLeads);

    expect(resWithAllLeads.status).toHaveBeenCalledWith(200);
    const payload = resWithAllLeads.json.mock.calls[0][0];
    expect(payload.success).toBe(true);
    expect(payload.data.hasAllLeadsAccess).toBe(true);
    expect(payload.data.allowedShowStatuses).toContain('APPLIED');
    expect((workerleadRepo.findLeadsByStatus as jest.Mock).mock.calls[0][11]).toBe(true);

    // 2. HR WITHOUT allLeads permission (e.g. Admin unchecked it) -> immediately restricted back to HR statuses
    const reqWithoutAllLeads: any = {
      user: {
        id: hrId,
        role: 'hr',
        permission: [{ module: 'workerLead', actions: ['view'] }],
      },
      query: { page: 1, limit: 10 },
    };
    const resWithoutAllLeads: any = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    await workerleadController.getWorkerLeadsbyRole(reqWithoutAllLeads, resWithoutAllLeads);

    expect(resWithoutAllLeads.status).toHaveBeenCalledWith(200);
    const restrictedPayload = resWithoutAllLeads.json.mock.calls[0][0];
    expect(restrictedPayload.data.hasAllLeadsAccess).toBe(false);
    expect(restrictedPayload.data.allowedShowStatuses).not.toContain('APPLIED');
    expect((workerleadRepo.findLeadsByStatus as jest.Mock).mock.calls[1][11]).toBe(false);
  });

  it('passes null adminId to findScheduledLeads when HR has workerLead.allLeads', async () => {
    (workerleadRepo.findScheduledLeads as jest.Mock).mockResolvedValue([]);

    expect(
      hasUserPermission(
        { role: 'hr', permission: [{ module: 'workerLead', actions: ['allLeads'] }] },
        [{ module: 'workerLead', action: 'allLeads' }]
      )
    ).toBe(true);

    const req: any = {
      user: {
        id: '65f0a1b2c3d4e5f6a7b8c9d1',
        role: 'hr',
        permission: [{ module: 'workerLead', actions: ['allLeads'] }],
      },
      query: {},
    };
    const res: any = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    await workerleadController.getScheduledLeads(req, res);
    expect(workerleadRepo.findScheduledLeads).toHaveBeenCalledWith(null);
  });
});
