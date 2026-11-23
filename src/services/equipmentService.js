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
    if (!id || !Types.ObjectId.isValid(id)) {
        throw new Error(`Invalid equipment ID format: "${id}". Must be a valid 24-character hexadecimal ObjectId.`);
    }
    const equipment = await Equipment.findById(id).populate("categoryId");
    if (!equipment) {
        throw new Error("Equipment not found");
    }
    return equipment;
};

const getEquipmentsByCategoryService = async (categoryId) => {
    return await Equipment.find({ categoryId }).populate("categoryId");
};



const findEquipmentByTheirMode = async (
    mode,
    id,
    minimalFields = false
) => {
    const match = {};

    if (mode === "rent") {
        match.isRentable = true;
    } else if (mode === "buy") {
        match.isPurchasable = true;
    } else {
        throw new Error("Invalid equipment mode");
    }

    if (id) {
        if (!Types.ObjectId.isValid(id)) {
            throw new Error("Invalid category ID");
        }

        match.categoryId = new Types.ObjectId(id);
    }

    const pipeline = [
        { $match: match }
    ];

    if (mode === "rent" && minimalFields) {
        pipeline.push({
            $project: {
                name: 1,
                pic: 1,
                rentPricePerMonth: 1
            }
        });
    } else if (mode === "rent") {
        pipeline.push({
            $project: {
                purchasePrice: 0,
                isPurchasable: 0
            }
        });
    } else if (mode === "buy") {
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
