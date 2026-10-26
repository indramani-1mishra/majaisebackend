const enqueryRepository = require("../repository/enqueryRepository");
const { sendMailOnAdmin } = require("../utils/sendmailonAdmin");
const { sendGreetToCoustomer } = require("../utils/sendGreetToCoustomer");
const { convertAddressToCordinate } = require("../utils/convertAdresstoCordinate");
const JobCard = require("../modals/jobcartModel");

const getISTComponents = (date) => {
    const istTime = new Date(date.getTime() + (5.5 * 60 * 60 * 1000));
    return {
        year: istTime.getUTCFullYear(),
        month: istTime.getUTCMonth() + 1,
        day: istTime.getUTCDate(),
        hour: istTime.getUTCHours(),
        minute: istTime.getUTCMinutes(),
        second: istTime.getUTCSeconds()
    };
};

const normalizeDateOnly = (value) => {
    if (!value) {
        const now = new Date();
        const ist = getISTComponents(now);
        return new Date(`${ist.year}-${String(ist.month).padStart(2, '0')}-${String(ist.day).padStart(2, '0')}T00:00:00.000+05:30`);
    }
    if (value instanceof Date) {
        const ist = getISTComponents(value);
        return new Date(`${ist.year}-${String(ist.month).padStart(2, '0')}-${String(ist.day).padStart(2, '0')}T00:00:00.000+05:30`);
    }
    if (typeof value === "string") {
        const datePart = value.split("T")[0];
        const [year, month, day] = datePart.split("-");
        if (year && month && day) {
            return new Date(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T00:00:00.000+05:30`);
        }
    }
    const parsed = new Date(value);
    if (isNaN(parsed.getTime())) {
        const now = new Date();
        const ist = getISTComponents(now);
        return new Date(`${ist.year}-${String(ist.month).padStart(2, '0')}-${String(ist.day).padStart(2, '0')}T00:00:00.000+05:30`);
    }
    const ist = getISTComponents(parsed);
    return new Date(`${ist.year}-${String(ist.month).padStart(2, '0')}-${String(ist.day).padStart(2, '0')}T00:00:00.000+05:30`);
};

const createEnquiryService = async (data, user) => {
    // Validations
    // Phone sanitization (strip +91, spaces, dashes, leading 0s)
    if (data.phone) {
        let clean = String(data.phone).trim().replace(/[\s\-\(\)]/g, "");
        if (clean.startsWith("+91")) clean = clean.slice(3);
        else if (clean.startsWith("91") && clean.length === 12) clean = clean.slice(2);
        clean = clean.replace(/^0+/, "");
        data.phone = clean;
    }

    if (data.alternateNumber) {
        let cleanAlt = String(data.alternateNumber).trim().replace(/[\s\-\(\)]/g, "");
        if (cleanAlt.startsWith("+91")) cleanAlt = cleanAlt.slice(3);
        else if (cleanAlt.startsWith("91") && cleanAlt.length === 12) cleanAlt = cleanAlt.slice(2);
        cleanAlt = cleanAlt.replace(/^0+/, "");
        data.alternateNumber = cleanAlt;
    }

    if (!data.phone) {
        throw new Error("Phone number is required");
    }

    if (!/^\d{10}$/.test(data.phone)) {
        throw new Error("Phone number must be a valid 10-digit number");
    }

    if (data.email && !/^\S+@\S+\.\S+$/.test(data.email)) {
        throw new Error("Invalid email format");
    }

    // Specific validation based on enquiry type
    if (data.enquiryType === "urgentEnquery") {
        if (!data.patientName) throw new Error("Patient name is required for urgent enquiry");
        if (!data.address) throw new Error("Address is required for urgent enquiry");
        if (!data.startDate) throw new Error("Start date is required for urgent enquiry");
    } else if (data.enquiryType === "serviceEnquery") {
        if (!data.service) {
            throw new Error("Service selection is required");
        }
    }

    if (!data.name) {
        data.name = data.motherName || data.patientName || "Customer";
    }

    if (!data.patientName && data.motherName) {
        data.patientName = data.motherName;
    }

    // Auto-geocode address if location coordinates are not provided
    if (!data.location || !data.location.latitude || !data.location.longitude) {
        const fullAddress = [data.address, data.city, data.pincode].filter(Boolean).join(", ");
        if (fullAddress) {
            try {
                const coords = await convertAddressToCordinate(fullAddress);
                data.location = {
                    latitude: coords.latitude,
                    longitude: coords.longitude
                };
            } catch (geoErr) {
                console.error("Geocoding failed for new enquiry:", geoErr.message);
            }
        }
    }

    // Call the repository to save
    const result = await enqueryRepository.createEnquiry(data);
    const issend = await sendGreetToCoustomer(data.phone, data.name);
    const issend2 = await sendMailOnAdmin(data);
    console.log(issend, issend2);

    return result;
};

const updateEnquiryService = async (id, data) => {
    const enquiry = await enqueryRepository.getEnquiryById(id);
    if (!enquiry) {
        throw new Error("Enquiry not found");
    }

    // Auto-geocode if address updated without coordinates
    if ((data.address || data.city || data.pincode) && (!data.location || !data.location.latitude)) {
        const activeAddress = data.address || enquiry.address;
        const activeCity = data.city || enquiry.city;
        const activePincode = data.pincode || enquiry.pincode;
        const fullAddress = [activeAddress, activeCity, activePincode].filter(Boolean).join(", ");
        if (fullAddress) {
            try {
                const coords = await convertAddressToCordinate(fullAddress);
                data.location = {
                    latitude: coords.latitude,
                    longitude: coords.longitude
                };
            } catch (geoErr) {
                console.error("Geocoding failed for updated enquiry:", geoErr.message);
            }
        }
    }

    return await enqueryRepository.updateEnquiry(id, data);
};

const updateEnquiryStatusService = async (id, status) => {
    const enquiry = await enqueryRepository.getEnquiryById(id);
    if (!enquiry) {
        throw new Error("Enquiry not found");
    }

    // Status validation
    const validStatuses = ["pending", "approved", "rejected"];
    if (!validStatuses.includes(status)) {
        throw new Error("Invalid status");
    }

    return await enqueryRepository.updateEnquiryStatus(id, status);
};

const getAllEnquiriesService = async (query, page, limit) => {
    // If the query provides type or status, use the specialized filtered method
    if (query.type || query.status) {
        return await enqueryRepository.getEnquiries({ type: query.type, status: query.status, page, limit });
    }
    return await enqueryRepository.getAllEnquiries(query);
};



const getEnquiryByIdService = async (id) => {
    return await enqueryRepository.getEnquiryById(id);
};

const deleteEnquiryService = async (id) => {
    const enquiry = await enqueryRepository.getEnquiryById(id);
    if (!enquiry) {
        throw new Error("Enquiry not found");
    }
    return await enqueryRepository.deleteEnquiry(id);
};

const getEnquiriesByStatusService = async (status) => {
    return await enqueryRepository.getEnquiryByStatus(status);
};

const getEnquiriesByTypeService = async (type) => {
    return await enqueryRepository.getEnquiryByType(type);
};

const getEnquiryByTypeAndStatusService = async (type, status) => {
    return await enqueryRepository.getEnquiries({ type, status });
};

const convertEnquiryStatusService = async (id, status) => {
    const enquiry = await enqueryRepository.getEnquiryById(id);
    if (!enquiry) {
        throw new Error("Enquiry not found");
    }
    const updateStatus = await enqueryRepository.updateEnquiryStatus(id, status);
    return updateStatus;
}

const getEnquiriesByClientIdService = async (clientId) => {
    return await enqueryRepository.getEnquiriesByClientId(clientId);
};

module.exports = {
    createEnquiryService,
    updateEnquiryService,
    updateEnquiryStatusService,
    getAllEnquiriesService,
    getEnquiryByIdService,
    deleteEnquiryService,
    getEnquiriesByStatusService,
    getEnquiriesByTypeService,
    getEnquiryByTypeAndStatusService,
    convertEnquiryStatusService,
    getEnquiriesByClientIdService
};
