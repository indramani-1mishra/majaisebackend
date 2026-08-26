const Equipment = require("../modals/Equipment");
const { Types } = require("mongoose");

const createEquipmentService = async (equipmentData) => {
    return await Equipment.create(equipmentData);
};

const updateEquipmentService = async (id, updateData) => {
    return await Equipment.findByIdAndUpdate(id, updateData, { new: true });
};

const deleteEquipmentService = async (id) => {
    return await Equipment.findByIdAndDelete(id);
};

const getAllEquipmentsService = async () => {
    return await Equipment.find({}).populate("categoryId");
};

const getEquipmentByIdService = async (id) => {
    const equipment = await Equipment.findById(id).populate("categoryId");
    if (!equipment) {
        throw new Error("Equipment not found");
    }
    return equipment;
};

const getEquipmentsByCategoryService = async (categoryId) => {
    return await Equipment.find({ categoryId }).populate("categoryId");
};



const findEquipmentByTheirMode = async (mode, id) => {

    const match = {};

    if (mode === "rent") {
        match.isRentable = true;
    }

    if (mode === "buy") {
        match.isPurchasable = true;
    }

    if (id) {
        match.categoryId = new Types.ObjectId(id);
    }

    const pipeline = [
        {
            $match: match
        }
    ];

    if (mode === "rent") {
        pipeline.push({
            $project: {
                purchasePrice: 0,
                isPurchasable: 0
            }
        });
    }

    if (mode === "buy") {
        pipeline.push({
            $project: {
                rentPricePerMonth: 0,
                isRentable: 0
            }
        });
    }

    return await Equipment.aggregate(pipeline);
};

module.exports = {
    createEquipmentService,
    updateEquipmentService,
    deleteEquipmentService,
    getAllEquipmentsService,
    getEquipmentByIdService,
    getEquipmentsByCategoryService,
    findEquipmentByTheirMode
};
