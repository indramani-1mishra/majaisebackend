const WorkerLead = require("../modals/workerlead");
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
            .populate("assignedHr", "name phone email"),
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
    return await WorkerLead.findById(id).populate("assignedHr", "name phone");
};

const updateLead = async (id, lead) => {
    return await WorkerLead.findByIdAndUpdate(id, lead, { returnDocument: 'after' }).populate("assignedHr", "name phone");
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


const findScheduledLeads = async () => {
    return await WorkerLead.find({
        $and: [
            {
                $or: [
                    { status: "SCHEDULED" },
                    { callStatus: "SCHEDULED" }
                ]
            },
            { scheduledCallDateAndTime: { $exists: true, $ne: null } },
            { scheduledCallDateAndTime: { $lte: new Date() } }
        ]
    }).populate("assignedHr");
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
    getLeadByFacebookLeadId
};
