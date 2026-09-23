const City = require("../modals/cityModel");

// 1. Post City or List of Cities (Admin only)
const createCity = async (req, res) => {
    try {
        const { cities, cityName, name, city, cityImage, image, picture, index, order } = req.body;

        // Image file from multer-s3 (uploaded to AWS S3 in cities/ folder)
        let uploadedImageUrl = "";
        if (req.file) {
            uploadedImageUrl = req.file.location || req.file.path || "";
        } else if (req.files) {
            const fileObj =
                req.files.image?.[0] ||
                req.files.cityImage?.[0] ||
                req.files.picture?.[0] ||
                req.files.file?.[0];
            if (fileObj) {
                uploadedImageUrl = fileObj.location || fileObj.path || "";
            }
        }

        // If a list/array of cities is provided
        const list = Array.isArray(cities) ? cities : (Array.isArray(req.body) ? req.body : null);

        if (list && list.length > 0) {
            const savedCities = [];
            for (let i = 0; i < list.length; i++) {
                const item = list[i];
                const cName = (typeof item === "string" ? item : (item.cityName || item.name || item.city || "")).trim();
                const cImage = typeof item === "object" && item !== null ? (item.cityImage || item.image || item.picture || "") : "";
                const rawIdx = typeof item === "object" && item !== null ? (item.index !== undefined ? item.index : item.order) : undefined;
                const parsedIdx = rawIdx !== undefined && rawIdx !== null && rawIdx !== "" ? parseInt(rawIdx, 10) : undefined;

                if (!cName) continue;

                const updatePayload = { cityName: cName };
                if (cImage) updatePayload.cityImage = cImage;
                if (parsedIdx !== undefined && !isNaN(parsedIdx)) {
                    updatePayload.index = parsedIdx;
                }

                // Upsert to prevent duplicate errors
                const cityDoc = await City.findOneAndUpdate(
                    { cityName: new RegExp(`^${cName}$`, "i") },
                    updatePayload,
                    { upsert: true, new: true, returnDocument: 'after', setDefaultsOnInsert: true }
                );
                savedCities.push(cityDoc);
            }

            return res.status(201).json({
                success: true,
                message: "Cities saved successfully",
                data: savedCities
            });
        }

        // Single City - check both req.body (form-data/json) and req.query (Postman Params tab)
        const finalCityName = (
            cityName ||
            name ||
            city ||
            req.query?.cityName ||
            req.query?.name ||
            req.query?.city ||
            ""
        ).trim();

        const finalCityImage =
            uploadedImageUrl ||
            cityImage ||
            image ||
            picture ||
            req.query?.cityImage ||
            req.query?.image ||
            "";

        const rawIndex = index !== undefined
            ? index
            : (order !== undefined
                ? order
                : (req.query?.index !== undefined
                    ? req.query?.index
                    : req.query?.order));

        let finalIndex = 0;
        if (rawIndex !== undefined && rawIndex !== null && rawIndex !== "") {
            const parsed = parseInt(rawIndex, 10);
            if (!isNaN(parsed)) {
                finalIndex = parsed;
            }
        }

        if (!finalCityName) {
            return res.status(400).json({
                success: false,
                message: "cityName is required (send via form-data body or query params)"
            });
        }

        // Check if already exists
        const exists = await City.findOne({ cityName: new RegExp(`^${finalCityName}$`, "i") });
        if (exists) {
            return res.status(400).json({
                success: false,
                message: `City '${finalCityName}' already exists`
            });
        }

        const newCity = await City.create({
            cityName: finalCityName,
            cityImage: finalCityImage,
            index: finalIndex
        });

        return res.status(201).json({
            success: true,
            message: "City added successfully",
            data: newCity
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message || "Error adding city"
        });
    }
};

// 2. Get All Cities (Public / User & Admin)
const getAllCities = async (req, res) => {
    try {
        const cities = await City.find().sort({ index: 1, cityName: 1 });
        return res.status(200).json({
            success: true,
            count: cities.length,
            data: cities
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message || "Error fetching cities"
        });
    }
};

// 3. Get Single City by ID
const getCityById = async (req, res) => {
    try {
        const city = await City.findById(req.params.id);
        if (!city) {
            return res.status(404).json({
                success: false,
                message: "City not found"
            });
        }
        return res.status(200).json({
            success: true,
            data: city
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message || "Error fetching city"
        });
    }
};

// 4. Update City (Admin only)
const updateCity = async (req, res) => {
    try {
        const { cityName, name, city, cityImage, image, picture } = req.body;
        // Image file from multer-s3 (uploaded to AWS S3 in cities/ folder)
        let uploadedImageUrl = "";
        if (req.file) {
            uploadedImageUrl = req.file.location || req.file.path || "";
        } else if (req.files) {
            const fileObj =
                req.files.image?.[0] ||
                req.files.cityImage?.[0] ||
                req.files.picture?.[0] ||
                req.files.file?.[0];
            if (fileObj) {
                uploadedImageUrl = fileObj.location || fileObj.path || "";
            }
        }

        const updateData = {};

        // Check both req.body (form-data/json) and req.query (Postman Params tab)
        const finalCityName = (
            cityName ||
            name ||
            city ||
            req.query?.cityName ||
            req.query?.name ||
            req.query?.city ||
            ""
        ).trim();
        if (finalCityName) updateData.cityName = finalCityName;

        const finalCityImage =
            uploadedImageUrl ||
            cityImage ||
            image ||
            picture ||
            req.query?.cityImage ||
            req.query?.image;
        if (finalCityImage !== undefined && finalCityImage !== "") {
            updateData.cityImage = finalCityImage;
        }

        const rawIndex = req.body.index !== undefined
            ? req.body.index
            : (req.body.order !== undefined
                ? req.body.order
                : (req.query?.index !== undefined
                    ? req.query?.index
                    : req.query?.order));

        if (rawIndex !== undefined && rawIndex !== null && rawIndex !== "") {
            const parsedIndex = parseInt(rawIndex, 10);
            if (!isNaN(parsedIndex)) {
                updateData.index = parsedIndex;
            }
        }

        const updatedCity = await City.findByIdAndUpdate(
            req.params.id,
            updateData,
            { returnDocument: 'after' }
        );

        if (!updatedCity) {
            return res.status(404).json({
                success: false,
                message: "City not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: "City updated successfully",
            data: updatedCity
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message || "Error updating city"
        });
    }
};

// 5. Delete City (Admin only)
const deleteCity = async (req, res) => {
    try {
        const deletedCity = await City.findByIdAndDelete(req.params.id);
        if (!deletedCity) {
            return res.status(404).json({
                success: false,
                message: "City not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: `City '${deletedCity.cityName}' deleted successfully`
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message || "Error deleting city"
        });
    }
};

module.exports = {
    createCity,
    getAllCities,
    getCityById,
    updateCity,
    deleteCity
};
