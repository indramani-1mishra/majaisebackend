const WorkerLead = require("../modals/workerlead");
const mongoose = require("mongoose");
require("../modals/adminModal");

const createLead = async (lead) => {
    return await WorkerLead.create(lead);
};

const getAllLeads = async (search, page = 1, limit = 10, status, callStatus, assignedHr) => {
    const query = {};

    if (search) {
        const searchRegex = new RegExp(search, 'i');
        query.$or = [
            { name: searchRegex },
            { phone: searchRegex },
            { currentCity: searchRegex },
            { workingCity: searchRegex }
        ];
    }

    if (status) {
        query.status = status;
    }

    if (callStatus) {
        query.callStatus = callStatus;
    }

    if (assignedHr) {
        query.assignedHr = assignedHr;
    }

    const skip = (page - 1) * limit;

    const [leads, total] = await Promise.all([
        WorkerLead.find(query)
            .sort({ createdAt: -1 })
            .skip(parseInt(skip))
            .limit(parseInt(limit))
            .populate("assignedHr", "name phone email role")
            .populate("assignedStaff", "name phone email role")
            .populate("assignedJrStaff", "name phone email role")
            .populate("statusHistory.changedBy", "name phone email role"),
        WorkerLead.countDocuments(query)
    ]);

    return {
        leads,
        total,
        page: parseInt(page),
        totalPages: Math.ceil(total / limit)
    };
};

const getLeadById = async (id) => {
    return await WorkerLead.findById(id)
        .populate("assignedHr", "name phone email role")
        .populate("assignedStaff", "name phone email role")
        .populate("assignedJrStaff", "name phone email role")
        .populate("scheduledBy", "name phone email role")
        .populate("statusHistory.changedBy", "name phone email role");
};

const updateLead = async (id, lead) => {
    return await WorkerLead.findByIdAndUpdate(id, lead, { returnDocument: 'after' })
        .populate("assignedHr", "name phone email role")
        .populate("assignedStaff", "name phone email role")
        .populate("assignedJrStaff", "name phone email role")
        .populate("scheduledBy", "name phone email role")
        .populate("statusHistory.changedBy", "name phone email role");
};

const deleteLead = async (id) => {
    return await WorkerLead.findByIdAndDelete(id).populate("assignedHr", "name");
};

const getLeadByPhone = async (phone) => {
    return await WorkerLead.findOne({ phone });
};
const getLeadByFacebookLeadId = async (facebookLeadId) => {
    return await WorkerLead.findOne({ facebookLeadId });
};
const updateLeadByPhone = async (phone, lead) => {
    return await WorkerLead.findOneAndUpdate({ phone }, lead, { returnDocument: 'after' }).populate("assignedHr", "name");
};


const findScheduledLeads = async (adminId) => {
    const conditions = [
        {
            $or: [
                { status: "SCHEDULED" },
                { callStatus: "SCHEDULED" }
            ]
        },
        { scheduledCallDateAndTime: { $exists: true, $ne: null } },
        { scheduledCallDateAndTime: { $lte: new Date() } }
    ];

    if (adminId) {
        conditions.push({ scheduledBy: adminId });
    }

    return await WorkerLead.find({ $and: conditions })
        .populate("scheduledBy", "name phone email role")
        .populate("assignedHr", "name phone email role")
        .populate("assignedStaff", "name phone email role")
        .populate("assignedJrStaff", "name phone email role");
};


const findLeadsByStatus = async (
    status,
    controlRole,
    adminId,
    role,
    page = 1,
    limit = 10,
    filterstatus,
    search,
    callStatus,
    dateFrom,
    dateTo
) => {
    page = Math.max(1, parseInt(page, 10) || 1);
    limit = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (page - 1) * limit;

    const permissionQuery = {};

    if (role !== "admin") {
        permissionQuery[controlRole] = new mongoose.Types.ObjectId(adminId);
        permissionQuery.status = { $in: status };

    }
    if (dateFrom && dateTo) {
        const start = new Date(dateFrom);
        start.setHours(0, 0, 0, 0);
        const end = new Date(dateTo);
        end.setHours(23, 59, 59, 999);
        permissionQuery.createdAt = { $gte: start, $lte: end };
    }
    if (search) {
        const cleanSearch = typeof search === 'string' ? search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : search;
        const searchRegex = new RegExp(cleanSearch, 'i');
        permissionQuery.$or = [
            { name: searchRegex },
            { phone: searchRegex },
            { currentCity: searchRegex },
            { workingCity: searchRegex }
        ];
    }

    const matchFilters = [];
    if (filterstatus && filterstatus !== "ALL") {
        matchFilters.push({ $match: { status: filterstatus } });
    }
    if (callStatus && callStatus !== "ALL") {
        matchFilters.push({ $match: { callStatus: callStatus } });
    }

    const result = await WorkerLead.aggregate([
        {
            $match: permissionQuery
        },
        {
            $facet: {
                leads: [
                    ...matchFilters,
                    { $sort: { createdAt: -1 } },
                    { $skip: skip },
                    { $limit: limit }
                ],

                metadata: [
                    ...matchFilters,
                    { $count: "total" }
                ],

                countbystatus: [
                    {
                        $group: {
                            _id: "$status",
                            count: { $sum: 1 }
                        }
                    }
                ]
            }
        },
        {
            $project: {
                leads: 1,
                total: {
                    $ifNull: [
                        { $arrayElemAt: ["$metadata.total", 0] },
                        0
                    ]
                },
                countbystatus: 1
            }
        }
    ]);
    const data = result[0] || { leads: [], total: 0, countbystatus: [] };
    if (data.leads && data.leads.length > 0) {
        await WorkerLead.populate(data.leads, [
            { path: "assignedHr", select: "name phone email role" },
            { path: "assignedStaff", select: "name phone email role" },
            { path: "assignedJrStaff", select: "name phone email role" },
            { path: "scheduledBy", select: "name phone email role" },
            { path: "statusHistory.changedBy", select: "name phone email role" }
        ]);
    }

    return {
        leads: data.leads,
        total: data.total,
        page,
        limit,
        totalPages: Math.ceil(data.total / limit),
        countbystatus: data.countbystatus
    };
};


module.exports = {
    createLead,
    getAllLeads,
    getLeadById,
    updateLead,
    deleteLead,
    getLeadByPhone,
    updateLeadByPhone,
    findScheduledLeads,
    getLeadByFacebookLeadId,
    findLeadsByStatus
};
