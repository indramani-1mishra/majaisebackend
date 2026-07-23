const adminPermissionService = require("../services/adminPermissionService");

const createPermissionController = async (req, res) => {
    try {
        const result = await adminPermissionService.createPermissionService(req.body);
        return res.status(201).json({
            success: true,
            data: result,
            message: "Permission record created successfully"
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const getPermissionByAdminIdController = async (req, res) => {
    try {
        const { adminId } = req.params;
        const result = await adminPermissionService.getPermissionByAdminIdService(adminId);
        return res.status(200).json({
            success: true,
            data: result
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const upsertPermissionController = async (req, res) => {
    try {
        const { adminId } = req.params;
        const permissions = Array.isArray(req.body) ? req.body : req.body?.permissions;
        const result = await adminPermissionService.upsertPermissionService(adminId, permissions);
        return res.status(200).json({
            success: true,
            data: result,
            message: "Permissions updated successfully"
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const removeActionPermissionController = async (req, res) => {
    try {
        const { adminId, module, action } = req.body;
        const result = await adminPermissionService.removeActionPermissionService(adminId, module, action);
        return res.status(200).json({
            success: true,
            data: result,
            message: "Action permission removed successfully"
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

const removeModulePermissionController = async (req, res) => {
    try {
        const { adminId, module } = req.body;
        const result = await adminPermissionService.removeModulePermissionService(adminId, module);
        return res.status(200).json({
            success: true,
            data: result,
            message: "Module permissions removed successfully"
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = {
    createPermissionController,
    getPermissionByAdminIdController,
    upsertPermissionController,
    removeActionPermissionController,
    removeModulePermissionController
};
