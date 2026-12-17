const Admin = require("../modals/adminModal");
require("../modals/AdminPermissionModel");
const { Types } = require("mongoose");

const createAdmin = async (data) => {
    const admin = new Admin(data);
    return await admin.save();
};

const findAdminByEmail = async (email) => {
    return await Admin.findOne({ email });
};

const findAdminByPhone = async (phone, includeSensitive = false) => {
    if (includeSensitive) {
        return await Admin.findOne({ phone }).select('+otp +refreshToken');
    }
    return await Admin.findOne({ phone });
};

const updateAdmin = async (id, data) => {
    return await Admin.findByIdAndUpdate(
        id,
        { $set: data },
        { returnDocument: 'after', runValidators: true }
    );
};

const deleteAdmin = async (id) => {
    return await Admin.findByIdAndDelete(id);
};

const getAllAdmins = async (query = {}) => {
    const { page = 1, limit = 100 } = query;

    return await Admin.find()
        .skip((page - 1) * limit)
        .limit(Number(limit));
};

const getAdminById = async (id) => {
    const admin = await Admin.findById(id);
    if (!admin) throw new Error("Admin not found");
    return admin;
};

const saveRefreshToken = async (id, refreshToken) => {
    return await Admin.findByIdAndUpdate(id, { refreshToken });
};

const removeRefreshToken = async (id) => {
    return await Admin.findByIdAndUpdate(id, { $unset: { refreshToken: "" } });
};

const findAdminByRefreshToken = async (refreshToken) => {
    return await Admin.findOne({ refreshToken });
};

const findActiveStaff = async () => {
    return await Admin.find({ accountStatus: "active", role: "staff" }).select("_id");
};

/**
 * Finds active staff members whose managing_City array partially matches the given lead city
 * (case-insensitive substring match in either direction, sorted deterministically for round-robin).
 */
const findActiveStaffByCity = async (city) => {
    const normalizedLeadCity = String(city || "").trim().toLowerCase();
    if (!normalizedLeadCity) return [];

    const staffMembers = await Admin.find({
        accountStatus: "active",
        role: "staff",
        managing_City: { $exists: true, $not: { $size: 0 } }
    })
        .select("_id name managing_City")
        .sort({ createdAt: 1, _id: 1 })
        .lean();

    return staffMembers.filter((staff) =>
        Array.isArray(staff.managing_City) &&
        staff.managing_City.some((managedCity) => {
            const candidate = String(managedCity || "").trim().toLowerCase();
            return (
                candidate.length >= 2 &&
                (normalizedLeadCity.includes(candidate) || candidate.includes(normalizedLeadCity))
            );
        })
    );
};

const addUnderStaffToAdmin = async (adminId, updateData) => {
    return await Admin.findByIdAndUpdate(
        adminId,
        updateData,
        { returnDocument: "after" }
    );
};

const removeUnderStaffFromAdmin = async (adminId, updateData) => {
    return await Admin.findByIdAndUpdate(
        adminId,
        updateData,
        { returnDocument: "after" }
    );
};

const findActiveJrStaff = async (staffId) => {
    const pipeline = [
        {
            $match: {
                _id: new Types.ObjectId(staffId),
                role: "staff",
                accountStatus: "active"
            }
        },
        {
            $lookup: {
                from: "admins",
                localField: "underJrStaff",
                foreignField: "_id",
                as: "juniorStaffDetails"
            }
        },
        {
            $project: {
                _id: 0,
                underJrStaff: {
                    $map: {
                        input: {
                            $filter: {
                                input: "$juniorStaffDetails",
                                as: "junior",
                                cond: {
                                    $eq: ["$$junior.accountStatus", "active"]
                                }
                            }
                        },
                        as: "junior",
                        in: "$$junior._id"
                    }
                }
            }
        }
    ];

    const result = await Admin.aggregate(pipeline);
    return result[0]?.underJrStaff || [];
};

const findHridbyStaffId = async (staffId) => {
    return await Admin.findOne({ underStaff: { $in: [staffId] }, role: "hr", accountStatus: "active" }).select("_id")
}

module.exports = {
    createAdmin,
    findAdminByEmail,
    findAdminByPhone,
    updateAdmin,
    deleteAdmin,
    getAllAdmins,
    getAdminById,
    saveRefreshToken,
    removeRefreshToken,
    findAdminByRefreshToken,
    findActiveStaff,
    findActiveStaffByCity,
    addUnderStaffToAdmin,
    removeUnderStaffFromAdmin,
    findActiveJrStaff,
    findHridbyStaffId
};