const AdminPermissionModel = require("../modals/AdminPermissionModel");
const mongoose = require("mongoose");

const createAdminPermissionRepository = async (data) => {
    try {
        return await AdminPermissionModel.create(data);
    } catch (error) {
        throw error;
    }
}

const getAdminPermissionByIdRepository = async (id) => {
    try {
        return await AdminPermissionModel.findById(id);
    } catch (error) {
        throw error;
    }
}

const getAdminPermissionByAdminIdRepository = async (adminId) => {
    try {
        return await AdminPermissionModel.findOne({ adminId });
    } catch (error) {
        throw error;
    }
}

const getAllAdminPermissionsRepository = async () => {
    try {
        return await AdminPermissionModel.find();
    } catch (error) {
        throw error;
    }
}

const updateAdminPermissionRepository = async (id, data) => {
    try {
        return await AdminPermissionModel.findByIdAndUpdate(
            id,
            data,
            { returnDocument: "after", runValidators: true }
        );
    } catch (error) {
        throw error;
    }
}

const deleteAdminPermissionRepository = async (id) => {
    try {
        return await AdminPermissionModel.findByIdAndDelete(id);
    } catch (error) {
        throw error;
    }
}

const removeActionPermissionRepository = async (adminId, module, action) => {
    try {
        const permission = await AdminPermissionModel.findOne({ adminId });
        if (!permission) {
            return null;
        }

        const modulePermission = permission.permissions.find(p => p.module === module);
        if (modulePermission) {
            // Filter the action out of the inner actions array
            modulePermission.actions = modulePermission.actions.filter(act => act !== action);

            // Clean up: If no actions left, remove the module config altogether
            if (modulePermission.actions.length === 0) {
                permission.permissions = permission.permissions.filter(p => p.module !== module);
            }

            await permission.save();
        }
        return permission;
    } catch (error) {
        throw error;
    }
}

const removeModulePermissionRepository = async (adminId, module) => {
    try {
        const permission = await AdminPermissionModel.findOne({ adminId });
        if (!permission) {
            return null;
        }
        permission.permissions = permission.permissions.filter(
            (p) => p.module !== module
        );
        await permission.save();
        return permission;
    } catch (error) {
        throw error;
    }
}

const upsertAdminPermissionByAdminIdRepository = async (adminId, permissions) => {
    try {
        return await AdminPermissionModel.findOneAndUpdate(
            { adminId },
            { adminId, permissions },
            { returnDocument: "after", upsert: true, runValidators: true }
        );
    } catch (error) {
        throw error;
    }
}

module.exports = {
    createAdminPermissionRepository,
    getAdminPermissionByIdRepository,
    getAdminPermissionByAdminIdRepository,
    getAllAdminPermissionsRepository,
    updateAdminPermissionRepository,
    deleteAdminPermissionRepository,
    removeActionPermissionRepository,
    removeModulePermissionRepository,
    upsertAdminPermissionByAdminIdRepository
}