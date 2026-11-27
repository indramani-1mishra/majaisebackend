const Equipment = require("../modals/Equipment");
const { Types } = require("mongoose");

const DEFAULT_GST_PERCENTAGE = 5;
const PRICE_MATCH_TOLERANCE = 1.0;

/**
 * Round a numeric currency value to 2 decimal places cleanly.
 */
const roundCurrency = (val) => Math.round((Number(val) + Number.EPSILON) * 100) / 100;

/**
 * Calculate GST-inclusive final rental and purchase prices.
 * If the caller supplied final amounts that match the calculated prices within
 * rounding tolerance, preserve them; otherwise enforce the calculated prices.
 */
const resolveFinalPrices = ({
    rentPricePerMonth,
    purchasePrice,
    gstpercentage,
    providedFinalRental,
    providedFinalPurchase
}) => {
    const rent = Number(rentPricePerMonth) || 0;
    const purchase = Number(purchasePrice) || 0;
    const gst = Number(gstpercentage) || 0;

    const calculatedFinalRental = roundCurrency(rent * (1 + gst / 100));
    const calculatedFinalPurchase = roundCurrency(purchase * (1 + gst / 100));

    let finalRentalPricePerMonth = calculatedFinalRental;
    if (
        providedFinalRental !== undefined &&
        providedFinalRental !== null &&
        providedFinalRental !== '' &&
        Number.isFinite(Number(providedFinalRental))
    ) {
        const provided = Number(providedFinalRental);
        if (Math.abs(provided - calculatedFinalRental) <= PRICE_MATCH_TOLERANCE) {
            finalRentalPricePerMonth = roundCurrency(provided);
        }
    }

    let finalpurchasePrice = calculatedFinalPurchase;
    if (
        providedFinalPurchase !== undefined &&
        providedFinalPurchase !== null &&
        providedFinalPurchase !== '' &&
        Number.isFinite(Number(providedFinalPurchase))
    ) {
        const provided = Number(providedFinalPurchase);
        if (Math.abs(provided - calculatedFinalPurchase) <= PRICE_MATCH_TOLERANCE) {
            finalpurchasePrice = roundCurrency(provided);
        }
    }

    return {
        finalRentalPricePerMonth,
        finalpurchasePrice
    };
};

const normalizeGstPercentage = (gstValue, fallback = DEFAULT_GST_PERCENTAGE) => {
    if (gstValue === undefined || gstValue === null || gstValue === '') {
        return fallback;
    }
    const gst = Number(gstValue);
    if (!Number.isFinite(gst) || gst < 0 || gst > 100) {
        throw new Error("GST percentage must be a valid number between 0 and 100");
    }
    return gst;
};

const createEquipmentService = async (equipmentData) => {
    const data = { ...equipmentData };

    if (!data.hsnnumber || typeof data.hsnnumber !== 'string' || !data.hsnnumber.trim()) {
        throw new Error("HSN number is required");
    }
    data.hsnnumber = data.hsnnumber.trim();

    if (data.rentPricePerMonth === undefined || !Number.isFinite(Number(data.rentPricePerMonth)) || Number(data.rentPricePerMonth) < 0) {
        throw new Error("Valid rentPricePerMonth is required");
    }
    if (data.purchasePrice === undefined || !Number.isFinite(Number(data.purchasePrice)) || Number(data.purchasePrice) < 0) {
        throw new Error("Valid purchasePrice is required");
    }

    data.rentPricePerMonth = Number(data.rentPricePerMonth);
    data.purchasePrice = Number(data.purchasePrice);
    data.gstpercentage = normalizeGstPercentage(data.gstpercentage, DEFAULT_GST_PERCENTAGE);

    const { finalRentalPricePerMonth, finalpurchasePrice } = resolveFinalPrices({
        rentPricePerMonth: data.rentPricePerMonth,
        purchasePrice: data.purchasePrice,
        gstpercentage: data.gstpercentage,
        providedFinalRental: data.finalRentalPricePerMonth,
        providedFinalPurchase: data.finalpurchasePrice
    });

    data.finalRentalPricePerMonth = finalRentalPricePerMonth;
    data.finalpurchasePrice = finalpurchasePrice;

    return await Equipment.create(data);
};

const updateEquipmentService = async (id, updateData) => {
    if (!id || !Types.ObjectId.isValid(id)) {
        throw new Error(`Invalid equipment ID format: "${id}". Must be a valid 24-character hexadecimal ObjectId.`);
    }

    const existing = await Equipment.findById(id);
    if (!existing) {
        throw new Error("Equipment not found");
    }

    const data = { ...updateData };

    if (data.hsnnumber !== undefined) {
        if (typeof data.hsnnumber !== 'string' || !data.hsnnumber.trim()) {
            throw new Error("HSN number cannot be empty");
        }
        data.hsnnumber = data.hsnnumber.trim();
    }

    const effectiveRentPrice = data.rentPricePerMonth !== undefined
        ? Number(data.rentPricePerMonth)
        : existing.rentPricePerMonth;
    if (!Number.isFinite(effectiveRentPrice) || effectiveRentPrice < 0) {
        throw new Error("Valid rentPricePerMonth is required");
    }

    const effectivePurchasePrice = data.purchasePrice !== undefined
        ? Number(data.purchasePrice)
        : existing.purchasePrice;
    if (!Number.isFinite(effectivePurchasePrice) || effectivePurchasePrice < 0) {
        throw new Error("Valid purchasePrice is required");
    }

    const existingGst = existing.gstpercentage !== undefined && existing.gstpercentage !== null
        ? existing.gstpercentage
        : DEFAULT_GST_PERCENTAGE;
    const effectiveGst = normalizeGstPercentage(data.gstpercentage, existingGst);

    if (data.rentPricePerMonth !== undefined) {
        data.rentPricePerMonth = effectiveRentPrice;
    }
    if (data.purchasePrice !== undefined) {
        data.purchasePrice = effectivePurchasePrice;
    }
    if (data.gstpercentage !== undefined || existing.gstpercentage === undefined || existing.gstpercentage === null) {
        data.gstpercentage = effectiveGst;
    }

    const { finalRentalPricePerMonth, finalpurchasePrice } = resolveFinalPrices({
        rentPricePerMonth: effectiveRentPrice,
        purchasePrice: effectivePurchasePrice,
        gstpercentage: effectiveGst,
        providedFinalRental: data.finalRentalPricePerMonth,
        providedFinalPurchase: data.finalpurchasePrice
    });

    data.finalRentalPricePerMonth = finalRentalPricePerMonth;
    data.finalpurchasePrice = finalpurchasePrice;

    return await Equipment.findByIdAndUpdate(id, data, { new: true, runValidators: true });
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
    mode = "rent",
    id,
    minimalFields = false
) => {
    const match = {};

    if (mode === "rent" || !mode) {
        match.isRentable = true;
    } else if (mode === "buy") {
        match.isPurchasable = true;
    } else if (mode === "all") {
        match.$or = [
            { isRentable: true },
            { isPurchasable: true },
            { isBoth: true }
        ];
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
                rentPricePerMonth: 1,
                finalRentalPricePerMonth: 1,
                gstpercentage: 1,
                hsnnumber: 1
            }
        });
    } else if (mode === "rent") {
        pipeline.push({
            $project: {
                purchasePrice: 0,
                finalpurchasePrice: 0,
                isPurchasable: 0
            }
        });
    } else if (mode === "buy") {
        pipeline.push({
            $project: {
                rentPricePerMonth: 0,
                finalRentalPricePerMonth: 0,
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
    findEquipmentByTheirMode,
    resolveFinalPrices
};
