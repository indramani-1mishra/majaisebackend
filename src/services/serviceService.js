const serviceRepository = require("../repository/serviceRepository");

/**
 * Creates a new service.
 */
const createServiceService = async (data) => {
    if (!data.name || !data.image || !data.subCategory) {
        throw new Error("Name, Image, and SubCategory are required");
    }
    return await serviceRepository.createService(data);
};

/**
 * Updates an existing service.
 */
const updateServiceService = async (id, data) => {
    const service = await serviceRepository.getServiceById(id);
    if (!service) {
        throw new Error("Service not found");
    }

    // Clean undefined/empty values
    const cleanedData = {};
    Object.keys(data).forEach((key) => {
        if (data[key] !== undefined && data[key] !== null && data[key] !== "") {
            cleanedData[key] = data[key];
        }
    });

    if (Object.keys(cleanedData).length === 0) {
        throw new Error("No valid fields provided for update");
    }

    return await serviceRepository.updateService(id, cleanedData);
};

/**
 * Gets all services with pagination and deep population.
 */
const getAllServicesService = async (query = {}) => {
    return await serviceRepository.getAllServices(query);
};

/**
 * Gets a service by its ID with full category/subcategory context.
 */
const getServiceByIdService = async (id) => {
    return await serviceRepository.getServiceById(id);
};

/**
 * Deletes a service.
 */
const deleteServiceService = async (id) => {
    const service = await serviceRepository.getServiceById(id);
    if (!service) {
        throw new Error("Service not found");
    }
    return await serviceRepository.deleteService(id);
};

/**
 * Gets services by SubCategory.
 */
const getServicesBySubCategoryService = async (subCategoryId) => {
    return await serviceRepository.getServiceBySubCategoryId(subCategoryId);
};

/**
 * Gets a specific service's price for a specific city.
 * Optimized to only return the relevant city's pricing info.
 */
const getServiceByidandCityService = async (id, city) => {
    if (!id || !city) {
        throw new Error("Service ID and City are required");
    }

    const service = await serviceRepository.getServiceByidandCity(id, city);
    if (!service) {
        throw new Error(`Service not available in ${city}`);
    }

    return service;
};

/**
 * Gets a unique list of all cities where services are available.
 */
const getallcityService = async () => {
    const cities = await serviceRepository.getallcity();
    if (!cities || cities.length === 0) {
        throw new Error("No service cities found");
    }
    return cities;
};

/**
 * Gets all services available in a specific city.
 */
const getServicesByCityService = async (city) => {
    return await serviceRepository.getServiceByCityName(city);
}

const getServiceByCityandSubCategoryIdService = async (city, subCategoryId) => {
    if (!city || !subCategoryId) {
        throw new Error("City and SubCategory ID are required");
    }
    const service = await serviceRepository.getServiceByCityandSubCategoryId(city, subCategoryId);
    if (!service) {
        throw new Error(`No service found for this subcategory in ${city}`);
    }
    return service;
};

const Skill = require("../modals/skillModel");

const getServiceSkillsService = async (serviceId, plan = "") => {
    if (!serviceId) {
        throw new Error("Service ID is required");
    }

    const service = await serviceRepository.getServiceById(serviceId);
    if (!service) {
        throw new Error("Service not found");
    }

    // 1. One-time services do not require skill selection
    if (service.serviceType === "one time") {
        return {
            showSkills: false,
            skillCategory: null,
            availableSkills: []
        };
    }

    const serviceName = (service.name || "").toLowerCase();
    const subCategoryName = (service.subCategory?.name || "").toLowerCase();
    const categoryName = (service.subCategory?.category?.name || "").toLowerCase();
    const planLower = (plan || "").toLowerCase();

    let targetCategory = "GDA BASIC";
    let isNurse = serviceName.includes("nurse") || subCategoryName.includes("nurse") || categoryName.includes("nurse");

    if (isNurse) {
        targetCategory = "NURSE";
    } else if (planLower === "advance" || planLower === "advanced" || serviceName.includes("advance")) {
        targetCategory = "GDA ADVANCE";
    } else if (planLower === "basic" || serviceName.includes("basic")) {
        targetCategory = "GDA BASIC";
    } else if (service.skillCategory) {
        const skillCatStr = String(service.skillCategory).toUpperCase();
        if (skillCatStr.includes("NURSE")) targetCategory = "NURSE";
        else if (skillCatStr.includes("ADVANCE")) targetCategory = "GDA ADVANCE";
        else if (skillCatStr.includes("BASIC")) targetCategory = "GDA BASIC";
    }

    // Fetch active skills for this category (with fallback to regex or GDA)
    let skills = await Skill.find({
        category: targetCategory,
        isActive: true
    }).select("_id name category");

    if (skills.length === 0 && targetCategory.startsWith("GDA")) {
        // Fallback to general GDA if specific subcategory not found
        skills = await Skill.find({
            category: { $in: [targetCategory, "GDA"] },
            isActive: true
        }).select("_id name category");
    }

    return {
        showSkills: true,
        skillCategory: targetCategory,
        availableSkills: skills
    };
};

module.exports = {
    createServiceService,
    updateServiceService,
    getAllServicesService,
    getServiceByIdService,
    deleteServiceService,
    getServicesBySubCategoryService,
    getServiceByidandCityService,
    getallcityService,
    getServicesByCityService,
    getServiceByCityandSubCategoryIdService,
    getServiceSkillsService
};
