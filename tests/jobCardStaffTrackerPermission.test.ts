import { hasUserPermission, isPermission } from '../src/middleware/authmiddleware';
import AdminPermissionModel from '../src/modals/AdminPermissionModel';
import permissionConfig from '../src/config/moduleActionPermissionConfigFile';

describe('JobCardStaffTracker separate permission isolation', () => {
  it('registers jobCardStaffTracker in AdminPermissionModel enum and permission config', () => {
    const permissionsSubSchema = AdminPermissionModel.schema.path('permissions') as unknown as {
      schema: { path: (name: string) => { enumValues?: string[] } };
    };
    const moduleEnumValues = permissionsSubSchema.schema.path('module').enumValues || [];

    expect(moduleEnumValues).toContain('jobCardStaffTracker');
    expect(moduleEnumValues).toContain('jobCard');

    expect(permissionConfig.MODULES).toContain('jobCardStaffTracker');
    const trackerEntry = permissionConfig.PERMISSIONS.find(
      (p: { module: string }) => p.module === 'jobCardStaffTracker'
    );
    expect(trackerEntry).toBeDefined();
    expect(trackerEntry.actions.map((a: { action: string }) => a.action)).toEqual(['view', 'update']);
  });

  it('denies access when staff only holds jobCard permission', () => {
    const jobCardOnlyUser = {
      id: 'staff-1',
      role: 'staff',
      permission: [
        { module: 'jobCard', actions: ['create', 'view', 'update', 'delete', 'assign', 'approve'] },
      ],
    };

    expect(hasUserPermission(jobCardOnlyUser, [{ module: 'jobCard', action: 'view' }])).toBe(true);
    expect(
      hasUserPermission(jobCardOnlyUser, [{ module: 'jobCardStaffTracker', action: 'view' }])
    ).toBe(false);
    expect(
      hasUserPermission(jobCardOnlyUser, [{ module: 'jobCardStaffTracker', action: 'update' }])
    ).toBe(false);

    const req = { user: jobCardOnlyUser } as unknown;
    const statusMock = jest.fn().mockReturnValue({ json: jest.fn() });
    const res = { status: statusMock } as unknown;
    const next = jest.fn();

    isPermission('jobCardStaffTracker', 'view')(req, res, next);
    expect(statusMock).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('allows access when staff holds jobCardStaffTracker permission or user is super-admin', () => {
    const trackerUser = {
      id: 'staff-2',
      role: 'staff',
      permission: [{ module: 'jobCardStaffTracker', actions: ['view', 'update'] }],
    };

    expect(hasUserPermission(trackerUser, [{ module: 'jobCardStaffTracker', action: 'view' }])).toBe(
      true
    );
    expect(
      hasUserPermission(trackerUser, [{ module: 'jobCardStaffTracker', action: 'update' }])
    ).toBe(true);
    expect(hasUserPermission(trackerUser, [{ module: 'jobCard', action: 'view' }])).toBe(false);

    const next = jest.fn();
    const res = { status: jest.fn().mockReturnValue({ json: jest.fn() }) } as unknown;
    isPermission('jobCardStaffTracker', 'view')({ user: trackerUser }, res, next);
    expect(next).toHaveBeenCalledTimes(1);

    const superAdmin = { id: 'admin-1', role: 'admin', permission: [] };
    expect(hasUserPermission(superAdmin, [{ module: 'jobCardStaffTracker', action: 'view' }])).toBe(
      true
    );
  });
});
