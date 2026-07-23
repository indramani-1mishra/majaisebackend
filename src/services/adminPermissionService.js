const adminPermissionRepo = require("../repository/adminPermissionrepo");

const createPermissionService = async (data) => {
    if (!data.adminId) {
        throw new Error("Admin ID is required to create permissions");
    }
    return await adminPermissionRepo.createAdminPermissionRepository(data);
};

const getPermissionByAdminIdService = async (adminId) => {
    if (!adminId) {
        throw new Error("Admin ID is required");
    }
    return await adminPermissionRepo.getAdminPermissionByAdminIdRepository(adminId);
};

const upsertPermissionService = async (adminId, permissions) => {
    if (!adminId) {
        throw new Error("Admin ID is required to update permissions");
    }
    if (!permissions || !Array.isArray(permissions)) {
        throw new Error("Permissions must be a valid array");
    }

    // Filter out invalid/empty permissions and actions
    const cleanedPermissions = permissions
        .filter(p => p && typeof p === 'object' && p.module && p.module.trim() !== '')
        .map(p => ({
            module: p.module.trim(),
            actions: Array.isArray(p.actions) 
                ? p.actions.map(act => typeof act === 'string' ? act.trim() : act).filter(act => act && act !== '') 
                : []
        }))
        .filter(p => p.actions.length > 0);

    return await adminPermissionRepo.upsertAdminPermissionByAdminIdRepository(adminId, cleanedPermissions);
};

const removeActionPermissionService = async (adminId, module, action) => {
    if (!adminId || !module || !action) {
        throw new Error("Admin ID, module, and action are required");
    }
    return await adminPermissionRepo.removeActionPermissionRepository(adminId, module, action);
};

const removeModulePermissionService = async (adminId, module) => {
    if (!adminId || !module) {
        throw new Error("Admin ID and module are required");
    }
    return await adminPermissionRepo.removeModulePermissionRepository(adminId, module);
};

module.exports = {
    createPermissionService,
    getPermissionByAdminIdService,
    upsertPermissionService,
    removeActionPermissionService,
    removeModulePermissionService
};
