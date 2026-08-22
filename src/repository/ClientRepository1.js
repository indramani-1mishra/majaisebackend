const Client = require("../modals/clientModel");

const createClientRepository = async (data) => {
    return await Client.create(data);
}

const updateClientRepository = async (id, data) => {
    return await Client.findByIdAndUpdate(id, data, { returnDocument: 'after' });
}

const deleteClientRepository = async (id) => {

    return await Client.findByIdAndDelete(id);
}

const getClientByIdRepository = async (id) => {
    return await Client.findById(id);
}

const getAllClientsRepository = async (search) => {
    let matchStage = {};
    if (search) {
        matchStage = {
            $or: [
                { name: { $regex: search, $options: "i" } },
                { email: { $regex: search, $options: "i" } },
                { phone: { $regex: search, $options: "i" } }
            ]
        };
    }

    const response = await Client.aggregate([
        { $match: matchStage },
        // Lookup active jobcard
        {
            $lookup: {
                from: "jobcards",
                let: { clientPhone: "$phone", clientId: "$_id" },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $or: [
                                    { $eq: ["$userId", "$$clientId"] },
                                    { $eq: ["$patientDetails.phone", "$$clientPhone"] }
                                ]
                            },
                            status: { $in: ["assigned", "ongoing"] }
                        }
                    },
                    {
                        $lookup: {
                            from: "services",
                            localField: "serviceDetails.service",
                            foreignField: "_id",
                            as: "serviceDetails.service"
                        }
                    },
                    {
                        $unwind: {
                            path: "$serviceDetails.service",
                            preserveNullAndEmptyArrays: true
                        }
                    },
                    { $sort: { createdAt: -1 } },
                    { $limit: 1 }
                ],
                as: "activeJobcard"
            }
        },
        // Lookup all jobcards (to link payments)
        {
            $lookup: {
                from: "jobcards",
                let: { clientPhone: "$phone", clientId: "$_id" },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $or: [
                                    { $eq: ["$userId", "$$clientId"] },
                                    { $eq: ["$patientDetails.phone", "$$clientPhone"] }
                                ]
                            }
                        }
                    }
                ],
                as: "allJobcards"
            }
        },
        // Lookup latest payment
        {
            $lookup: {
                from: "clientpayments",
                let: { clientId: "$_id", jobCardIds: "$allJobcards._id" },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $or: [
                                    { $eq: ["$userId", "$$clientId"] },
                                    { $in: ["$jobCardId", "$$jobCardIds"] }
                                ]
                            }
                        }
                    },
                    { $sort: { createdAt: -1 } },
                    { $limit: 1 }
                ],
                as: "latestPayment"
            }
        },
        // Project fields
        {
            $project: {
                _id: 1,
                name: 1,
                phone: 1,
                email: 1,
                image: 1,
                isPhoneVerified: 1,
                address: 1,
                city: 1,
                state: 1,
                pincode: 1,
                gender: 1,
                age: 1,
                activeJobcard: { $arrayElemAt: ["$activeJobcard", 0] },
                latestPayment: { $arrayElemAt: ["$latestPayment", 0] }
            }
        },
        { $sort: { createdAt: -1 } }
    ]);

    return response;
}

const getAllActiveClientsRepository = async () => {
    const response = await Client.aggregate([
        {
            $lookup: {
                from: "jobcards",
                let: { userId: "$_id" },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $and: [
                                    { $eq: ["$userId", "$$userId"] },
                                    { $eq: ["$status", "assigned"] }
                                ]
                            },
                        },
                    },

                ],
                as: "jobcards",
            },
        },
        {
            $match: {
                jobcards: { $ne: [] }
            }
        },

        {
            $project: {
                _id: 1,
                name: 1,
                phone: 1,
                email: 1,

            }
        }
    ])
    return response;
}

const getAllInactiveClientsRepository = async () => {
    const activeClients = await getAllActiveClientsRepository();
    const activeIds = activeClients.map(c => c._id);
    return await Client.find({ _id: { $nin: activeIds } }).select("_id name phone email");
}

const findClientByPhoneRepository = async (phone) => {
    return await Client.findOne({ phone });
}

const findClientByEmailRepository = async (email) => {
    return await Client.findOne({ email });
}

const findClientByPhoneOrEmailRepository = async (phone, email) => {
    return await Client.findOne({ $or: [{ phone }, { email }] });
}

const saveRefreshToken = async (id, refreshToken) => {
    return await Client.findByIdAndUpdate(id, { refreshToken }, { returnDocument: 'after' });
}

const findClientByRefreshToken = async (refreshToken) => {
    return await Client.findOne({ refreshToken });
}

const removeRefreshToken = async (id) => {
    return await Client.findByIdAndUpdate(id, { refreshToken: null }, { returnDocument: 'after' });
}


module.exports = {
    createClientRepository,
    updateClientRepository,
    deleteClientRepository,
    getClientByIdRepository,
    getAllClientsRepository,
    getAllActiveClientsRepository,
    getAllInactiveClientsRepository,
    findClientByPhoneRepository,
    findClientByEmailRepository,
    findClientByPhoneOrEmailRepository,
    saveRefreshToken,
    findClientByRefreshToken,
    removeRefreshToken
}