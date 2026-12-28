const adminRepository = require("../repository/adminrepository");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const { JWT_SECRET } = require("../config/serverConfig");
const {
    createAdminPermissionRepository,
    upsertAdminPermissionByAdminIdRepository,
    getAdminPermissionByAdminIdRepository
} = require("../repository/adminPermissionrepo");
const AdminPermissionModel = require("../modals/AdminPermissionModel");

/**
 * Normalizes managing_City input from JSON strings, comma-separated strings, or arrays
 * into a deduplicated array of trimmed city names.
 */
const normalizeManagingCities = (rawCities) => {
    if (rawCities === undefined || rawCities === null) return undefined;

    let items = [];
    if (Array.isArray(rawCities)) {
        items = rawCities.flatMap((entry) => {
            if (typeof entry !== "string") return [];
            const trimmed = entry.trim();
            if (trimmed.startsWith("[")) {
                try {
                    const parsed = JSON.parse(trimmed);
                    return Array.isArray(parsed) ? parsed : [trimmed];
                } catch {
                    return [trimmed];
                }
            }
            return trimmed.split(",");
        });
    } else if (typeof rawCities === "string") {
        const trimmed = rawCities.trim();
        if (!trimmed) return [];
        if (trimmed.startsWith("[")) {
            try {
                const parsed = JSON.parse(trimmed);
                items = Array.isArray(parsed) ? parsed : [trimmed];
            } catch {
                items = trimmed.split(",");
            }
        } else {
            items = trimmed.split(",");
        }
    } else {
        return [];
    }

    const seen = new Set();
    const cleaned = [];
    for (const item of items) {
        const cityName = String(item || "").trim();
        if (!cityName) continue;
        const lower = cityName.toLowerCase();
        if (!seen.has(lower)) {
            seen.add(lower);
            cleaned.push(cityName);
        }
    }
    return cleaned;
};


const createAdminService = async (data) => {

    if (!data.email) {
        throw new Error("Email is required");
    }

    if (!data.name) {
        throw new Error("Name is required");
    }

    if (!data.phone) {
        throw new Error("Phone is required");
    }

    if (!data.role) {
        throw new Error("Role is required");
    }

    if (!data.password || String(data.password).trim().length < 6) {
        throw new Error("Password is required (minimum 6 characters)");
    }


    // Phone Validation
    if (!/^\d{10}$/.test(data.phone)) {
        throw new Error("Phone must be 10 digits");
    }


    // Email Validation
    if (!/^\S+@\S+\.\S+$/.test(data.email)) {
        throw new Error("Invalid email");
    }


    // Check Existing Admin
    const existingAdmin =
        await adminRepository.findAdminByEmail(data.email);

    if (existingAdmin) {
        throw new Error("Admin already exists");
    }


    const payload = { ...data, password: String(data.password).trim() };
    if (payload.managing_City !== undefined) {
        payload.managing_City = normalizeManagingCities(payload.managing_City) || [];
    }

    // Create Admin (password is hashed automatically by adminModal pre('save') hook)
    const admin =
        await adminRepository.createAdmin(payload);


    // Create Permissions For Non-Admin Roles (HR / Staff)
    if (admin.role !== "admin") {
        const initialPermissions = (data.permissions && Array.isArray(data.permissions))
            ? data.permissions
            : [];

        await createAdminPermissionRepository({
            adminId: admin._id,
            permissions: initialPermissions
        });
    }

    const adminSafe = admin.toObject ? admin.toObject() : { ...admin };
    delete adminSafe.password;
    return adminSafe;
};

const approveAdminService = async (id, adminId) => {
    const admin = await adminRepository.getAdminById(id);
    const approver = await adminRepository.getAdminById(adminId);
    if (approver.role !== "admin") {
        throw new Error("Only admin can approve");
    }
    if (!admin) {
        throw new Error("Admin not found");
    }
    const updatedAdmin = await adminRepository.updateAdmin(id, { accountStatus: "active" });
    const token = jwt.sign({ id: updatedAdmin._id, email: updatedAdmin.email, role: updatedAdmin.role }, JWT_SECRET, { expiresIn: "7d" });
    return { admin: updatedAdmin, token };
};

const deactivateAdminService = async (id, adminId) => {
    const admin = await adminRepository.getAdminById(id);
    const deactivator = await adminRepository.getAdminById(adminId);
    if (deactivator.role !== "admin") {
        throw new Error("Only admin can deactivate");
    }
    if (!admin) {
        throw new Error("Admin not found");
    }
    return await adminRepository.updateAdmin(id, { accountStatus: "deactivated" });
}
const updateAdminService = async (id, data) => {
    const admin = await adminRepository.getAdminById(id);
    if (!admin) {
        throw new Error("Admin not found");
    }

    const payload = { ...data };
    if (payload.password && String(payload.password).trim()) {
        if (String(payload.password).trim().length < 6) {
            throw new Error("Password must be at least 6 characters");
        }
        payload.password = await bcrypt.hash(String(payload.password).trim(), 10);
    } else {
        delete payload.password;
    }
    if (payload.managing_City !== undefined) {
        payload.managing_City = normalizeManagingCities(payload.managing_City) || [];
    }

    const updateData = await adminRepository.updateAdmin(id, payload);
    const safeUpdate = updateData?.toObject ? updateData.toObject() : { ...updateData };
    delete safeUpdate.password;
    return safeUpdate;

};

const getAllAdminsService = async (query) => {
    const admins = await adminRepository.getAllAdmins(query);
    const adminsPlain = admins.map(admin => admin.toObject());
    const adminIds = adminsPlain.map(admin => admin._id);

    const permissionsList = await AdminPermissionModel.find({ adminId: { $in: adminIds } });

    const permissionsMap = {};
    permissionsList.forEach(p => {
        permissionsMap[p.adminId.toString()] = p.permissions;
    });

    adminsPlain.forEach(admin => {
        delete admin.password;
        admin.permissions = permissionsMap[admin._id.toString()] || [];
    });

    return adminsPlain;
};

const getAdminByIdService = async (id) => {
    const admin = await adminRepository.getAdminById(id);
    if (!admin) {
        throw new Error("Admin not found");
    }
    const adminObj = admin.toObject();
    delete adminObj.password;
    const permission = await getAdminPermissionByAdminIdRepository(id);
    adminObj.permissions = permission ? permission.permissions : [];
    return adminObj;
};

const makeAdminService = async (id) => {
    const admin = await adminRepository.getAdminById(id);
    if (!admin) {
        throw new Error("Admin not found");
    }

    return await adminRepository.updateAdmin(id, { role: "admin" });
};

const addUnderStaffService = async (adminId, underStaffId) => {
    const hr = await adminRepository.getAdminById(adminId);
    if (!hr) {
        throw new Error("HR / Supervisor not found");
    }

    const staff = await adminRepository.getAdminById(underStaffId);
    if (!staff) {
        throw new Error("Staff not found");
    }

    const role = hr.role;
    const staffRole = staff.role;

    if (role !== "hr" && role !== "staff") {
        throw new Error("Invalid role if client is not an HR or staff member");
    }

    if (staffRole === "admin") {
        throw new Error("Invalid role for under staff, admin cannot be under staff");
    }

    if (role === "hr" && staffRole === "hr") {
        throw new Error("Invalid role for under staff, hr cannot be under hr");
    }

    if (staffRole === "staff" && role === "staff") {
        throw new Error("Invalid role for under staff, staff cannot be under staff");
    }

    const updatedata = role === "hr" 
        ? { $addToSet: { underStaff: underStaffId } } 
        : { $addToSet: { underJrStaff: underStaffId } };

    return await adminRepository.addUnderStaffToAdmin(adminId, updatedata);
};

const removeUnderStaffService = async (adminId, underStaffId) => {
    const supervisor = await adminRepository.getAdminById(adminId);
    if (!supervisor) {
        throw new Error("Supervisor/HR not found");
    }

    const { role } = supervisor;
    if (role !== "hr" && role !== "staff") {
        throw new Error("Only HR or Staff members can manage subordinates");
    }

    const updateData = role === "hr"
        ? { $pull: { underStaff: underStaffId } }
        : { $pull: { underJrStaff: underStaffId } };

    return await adminRepository.removeUnderStaffFromAdmin(adminId, updateData);
};

module.exports = {
    createAdminService,
    findAdminByEmailService: adminRepository.findAdminByEmail,
    updateAdminService,
    deleteAdminService: adminRepository.deleteAdmin,
    getAllAdminsService,
    getAdminByIdService,
    approveAdminService,
    deactivateAdminService,
    makeAdminService,
    addUnderStaffService,
    removeUnderStaffService
};