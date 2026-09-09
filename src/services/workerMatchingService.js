const mongoose = require("mongoose");
const Worker = require("../modals/workerModel");
<<<<<<< HEAD
const Skill = require("../modals/skillModel");
const JobCard = require("../modals/jobcartModel");
const Enquiry = require("../modals/enqueryModel");
const Client = require("../modals/clientModel");
const LocationLog = require("../modals/locationLogModel");
const convertAddressToCordinate = require("../utils/convertAdresstoCordinate");

/**
 * Calculates Haversine distance between two coordinates in kilometers.
 */
function calculateDistance(lat1, lon1, lat2, lon2) {
    if (!lat1 || !lon1 || !lat2 || !lon2) return null;
    const R = 6371; // Earth radius in km
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Number((R * c).toFixed(1));
}

/**
 * Resolves context params from jobCardId, enquiryId, phone, or userId.
 */
async function resolveBookingContext(params) {
    let {
        jobCardId,
        enquiryId,
        phone,
        userId,
        latitude,
        longitude,
        serviceId,
        preferredStaff,
        patientHeight,
        patientWeight,
        requestedSkills = [],
        city
    } = params;

    // 1. Resolve from JobCard
    if (jobCardId) {
        const jobCard = await JobCard.findById(jobCardId).populate("serviceDetails.service").populate("skills");
        if (jobCard) {
            serviceId = serviceId || jobCard.serviceDetails?.service?._id || jobCard.serviceDetails?.service;
            preferredStaff = preferredStaff || jobCard.patientDetails?.preferredStaff;
            patientHeight = patientHeight || jobCard.patientDetails?.height;
            patientWeight = patientWeight || jobCard.patientDetails?.weight;
            city = city || jobCard.patientDetails?.city;
            
            if (jobCard.requestedSkills && jobCard.requestedSkills.length > 0) {
                requestedSkills = Array.from(new Set([...requestedSkills, ...jobCard.requestedSkills]));
            }
            if (jobCard.skills && jobCard.skills.length > 0) {
                const skillNames = jobCard.skills.map(s => s.name || s);
                requestedSkills = Array.from(new Set([...requestedSkills, ...skillNames]));
            }

            // Attempt geocoding if lat/lng not provided
            if (!latitude || !longitude) {
                const addressStr = `${jobCard.patientDetails?.address || ''} ${jobCard.patientDetails?.city || ''} ${jobCard.patientDetails?.pincode || ''}`.trim();
                if (addressStr) {
                    try {
                        const coords = await convertAddressToCordinate(addressStr);
                        if (coords && coords.latitude) {
                            latitude = coords.latitude;
                            longitude = coords.longitude;
                        }
                    } catch (e) {
                        console.warn("[Matcher] Geocoding error for JobCard address:", e.message);
=======
const JobCard = require("../modals/jobcartModel");
const Enquiry = require("../modals/enqueryModel");
const Client = require("../modals/clientModel");
const Service = require("../modals/serviceModel");
const Skill = require("../modals/skillModel");
const LocationLog = require("../modals/locationLogModel");
const getDistance = require("../utils/getDistanse");
const { convertAddressToCordinate } = require("../utils/convertAdresstoCordinate");
const { normalizeBookingSkills } = require("../utils/serviceSkillsHelper");

/**
 * Calculates total minutes from time string or Date in IST timezone
 */
const calculateTotalMinutes = (time) => {
    if (!time) return 0;
    const date = new Date(time);
    if (isNaN(date.getTime())) return 0;
    const formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    });
    const parts = formatter.formatToParts(date);
    const hours = parseInt(parts.find(p => p.type === 'hour')?.value || '0', 10);
    const minutes = parseInt(parts.find(p => p.type === 'minute')?.value || '0', 10);
    return hours * 60 + minutes;
};

const getIntervals = (from, to) => {
    if (from <= to) {
        return [{ from, to }];
    } else {
        return [
            { from, to: 1440 },
            { from: 0, to }
        ];
    }
};

const checkSlotOverlap = (from1, to1, from2, to2) => {
    const intervals1 = getIntervals(from1, to1);
    const intervals2 = getIntervals(from2, to2);
    return intervals1.some(i1 =>
        intervals2.some(i2 => i1.from < i2.to && i2.from < i1.to)
    );
};

/**
 * Shortlist & match workers for a booking or custom filter criteria
 */
const findMatchedWorkersForBooking = async (options = {}) => {
    try {
        const {
            jobCardId,
            enquiryId,
            userId,
            phone,
            radius,
            filterBusy = true,
            matchGender = true,
            matchHeightCapacity = false,
            matchWeightCapacity = false,
            matchSkills = true,
            limit = 50,
            page = 1
        } = options;

        let resolvedServiceId = options.serviceId || null;
        let serviceName = "";
        let serviceType = "";
        let is12Hour = false;
        let checkInTime = options.checkInTime || null;
        let checkOutTime = options.checkOutTime || null;

        let patientName = "";
        let patientAddress = "";
        let patientCity = "";
        let patientPincode = "";
        let patientHeight = options.patientHeight ? Number(options.patientHeight) : null;
        let patientWeight = options.patientWeight ? Number(options.patientWeight) : null;
        let preferredStaff = options.preferredStaff || "";

        let userLatitude = options.latitude ? parseFloat(options.latitude) : null;
        let userLongitude = options.longitude ? parseFloat(options.longitude) : null;
        let clientDoc = null;
        let linkedJobCardId = jobCardId || null;

        let bookingSkillsRaw = [];
        if (options.skills) {
            bookingSkillsRaw.push(options.skills);
        }
        if (options.requestedSkills) {
            bookingSkillsRaw.push(options.requestedSkills);
        }

        // 1. Load JobCard Context if provided
        if (jobCardId) {
            const safeJobCardId = typeof jobCardId === 'string' ? jobCardId.trim() : jobCardId;
            const jobCard = await JobCard.findById(safeJobCardId)
                .populate("serviceDetails.service")
                .populate("skills", "name category")
                .populate("patientDetails.skills", "name category")
                .populate("userId")
                .populate("inquiryId")
                .lean();

            if (jobCard) {
                linkedJobCardId = jobCard._id.toString();
                if (jobCard.serviceDetails?.service) {
                    resolvedServiceId = jobCard.serviceDetails.service._id?.toString() || jobCard.serviceDetails.service;
                    serviceName = jobCard.serviceDetails.service.name || "";
                    serviceType = jobCard.serviceDetails.service.serviceType || "";
                    is12Hour = serviceType.toLowerCase().includes("12 hour");
                }

                checkInTime = checkInTime || jobCard.checkInTime;
                checkOutTime = checkOutTime || jobCard.checkOutTime;

                patientName = jobCard.patientDetails?.name || "";
                patientAddress = jobCard.patientDetails?.address || "";
                patientCity = jobCard.patientDetails?.city || "";
                patientPincode = jobCard.patientDetails?.pincode || "";

                if (patientHeight === null && jobCard.patientDetails?.height) {
                    patientHeight = Number(jobCard.patientDetails.height);
                }
                if (patientWeight === null && jobCard.patientDetails?.weight) {
                    patientWeight = Number(jobCard.patientDetails.weight);
                }
                if (!preferredStaff && jobCard.patientDetails?.preferredStaff) {
                    preferredStaff = jobCard.patientDetails.preferredStaff;
                }

                // Check client coordinates
                clientDoc = jobCard.userId;
                if (!userLatitude && clientDoc?.latitude && clientDoc?.longitude) {
                    userLatitude = parseFloat(clientDoc.latitude);
                    userLongitude = parseFloat(clientDoc.longitude);
                }

                // Fallback to inquiry coordinates
                if (!userLatitude && jobCard.inquiryId?.latitude && jobCard.inquiryId?.longitude) {
                    userLatitude = parseFloat(jobCard.inquiryId.latitude);
                    userLongitude = parseFloat(jobCard.inquiryId.longitude);
                }

                // Collect skills from jobCard if not explicitly passed in options
                if (bookingSkillsRaw.length === 0) {
                    if (jobCard.skills && jobCard.skills.length > 0) bookingSkillsRaw.push(...jobCard.skills);
                    if (jobCard.requestedSkills && jobCard.requestedSkills.length > 0) bookingSkillsRaw.push(...jobCard.requestedSkills);
                    if (jobCard.patientDetails?.skills && jobCard.patientDetails.skills.length > 0) bookingSkillsRaw.push(...jobCard.patientDetails.skills);
                    if (jobCard.patientDetails?.requestedSkills && jobCard.patientDetails.requestedSkills.length > 0) bookingSkillsRaw.push(...jobCard.patientDetails.requestedSkills);
                }
            }
        }

        // 2. Load Enquiry Context if provided (and no jobCardId yet)
        if (enquiryId && !linkedJobCardId) {
            const safeEnquiryId = typeof enquiryId === 'string' ? enquiryId.trim() : enquiryId;
            const enquiry = await Enquiry.findById(safeEnquiryId)
                .populate("service")
                .populate("skills", "name category")
                .populate("client")
                .lean();

            if (enquiry) {
                if (enquiry.service) {
                    resolvedServiceId = resolvedServiceId || enquiry.service._id?.toString() || enquiry.service;
                    serviceName = serviceName || enquiry.service.name || "";
                    serviceType = serviceType || enquiry.service.serviceType || "";
                    is12Hour = serviceType.toLowerCase().includes("12 hour");
                }

                patientName = patientName || enquiry.patientName || enquiry.name || "";
                patientAddress = patientAddress || enquiry.address || "";
                patientCity = patientCity || enquiry.city || "";
                patientPincode = patientPincode || enquiry.pincode || "";

                if (patientHeight === null && enquiry.height) patientHeight = Number(enquiry.height);
                if (patientWeight === null && enquiry.weight) patientWeight = Number(enquiry.weight);
                if (!preferredStaff && enquiry.preferredStaff) preferredStaff = enquiry.preferredStaff;

                clientDoc = enquiry.client;
                if (!userLatitude && enquiry.latitude && enquiry.longitude) {
                    userLatitude = parseFloat(enquiry.latitude);
                    userLongitude = parseFloat(enquiry.longitude);
                } else if (!userLatitude && clientDoc?.latitude && clientDoc?.longitude) {
                    userLatitude = parseFloat(clientDoc.latitude);
                    userLongitude = parseFloat(clientDoc.longitude);
                }

                // Collect skills from enquiry if not explicitly passed
                if (bookingSkillsRaw.length === 0) {
                    if (enquiry.skills && enquiry.skills.length > 0) bookingSkillsRaw.push(...enquiry.skills);
                    if (enquiry.requestedSkills && enquiry.requestedSkills.length > 0) bookingSkillsRaw.push(...enquiry.requestedSkills);
                }
            }
        }

        // 3. Find Client by userId or phone if provided
        if (!clientDoc && (userId || phone)) {
            if (userId && mongoose.isValidObjectId(userId)) {
                clientDoc = await Client.findById(userId).lean();
            }
            if (!clientDoc && phone) {
                const cleanPhone = phone.toString().replace(/\D/g, "").slice(-10);
                clientDoc = await Client.findOne({
                    $or: [
                        { phone: phone.toString().trim() },
                        { phone: cleanPhone },
                        { phone: new RegExp(cleanPhone + "$") }
                    ]
                }).lean();
            }
        }

        // If clientDoc found, extract coordinates and address details
        if (clientDoc) {
            if (!userLatitude && clientDoc.latitude && clientDoc.longitude) {
                userLatitude = parseFloat(clientDoc.latitude);
                userLongitude = parseFloat(clientDoc.longitude);
            }
            if (!patientAddress) patientAddress = clientDoc.address || "";
            if (!patientCity) patientCity = clientDoc.city || "";
            if (!patientPincode) patientPincode = clientDoc.pincode || clientDoc.zip || "";

            // If no jobCard was explicitly passed, auto-find the customer's latest booking (JobCard)
            if (!linkedJobCardId) {
                const phoneStr = (phone || clientDoc.phone || "").toString().replace(/\D/g, "").slice(-10);
                const orCriteria = [{ userId: clientDoc._id }];
                if (phoneStr) {
                    orCriteria.push({ "patientDetails.phone": phoneStr });
                    orCriteria.push({ "patientDetails.phone": new RegExp(phoneStr + "$") });
                }

                const latestBooking = await JobCard.findOne({ $or: orCriteria })
                    .populate("serviceDetails.service")
                    .populate("skills", "name category")
                    .populate("patientDetails.skills", "name category")
                    .sort({ createdAt: -1 })
                    .lean();

                if (latestBooking) {
                    linkedJobCardId = latestBooking._id.toString();
                    if (!resolvedServiceId && latestBooking.serviceDetails?.service) {
                        resolvedServiceId = latestBooking.serviceDetails.service._id?.toString() || latestBooking.serviceDetails.service;
                        serviceName = latestBooking.serviceDetails.service.name || "";
                        serviceType = latestBooking.serviceDetails.service.serviceType || "";
                        is12Hour = serviceType.toLowerCase().includes("12 hour");
                    }
                    checkInTime = checkInTime || latestBooking.checkInTime;
                    checkOutTime = checkOutTime || latestBooking.checkOutTime;

                    if (!patientName) patientName = latestBooking.patientDetails?.name || "";
                    if (!patientAddress) patientAddress = latestBooking.patientDetails?.address || "";
                    if (!patientCity) patientCity = latestBooking.patientDetails?.city || "";
                    if (!patientPincode) patientPincode = latestBooking.patientDetails?.pincode || "";

                    if (patientHeight === null && latestBooking.patientDetails?.height) {
                        patientHeight = Number(latestBooking.patientDetails.height);
                    }
                    if (patientWeight === null && latestBooking.patientDetails?.weight) {
                        patientWeight = Number(latestBooking.patientDetails.weight);
                    }
                    if (!preferredStaff && latestBooking.patientDetails?.preferredStaff) {
                        preferredStaff = latestBooking.patientDetails.preferredStaff;
                    }

                    // Collect skills from latestBooking if not explicitly passed
                    if (bookingSkillsRaw.length === 0) {
                        if (latestBooking.skills && latestBooking.skills.length > 0) bookingSkillsRaw.push(...latestBooking.skills);
                        if (latestBooking.requestedSkills && latestBooking.requestedSkills.length > 0) bookingSkillsRaw.push(...latestBooking.requestedSkills);
                        if (latestBooking.patientDetails?.skills && latestBooking.patientDetails.skills.length > 0) bookingSkillsRaw.push(...latestBooking.patientDetails.skills);
                        if (latestBooking.patientDetails?.requestedSkills && latestBooking.patientDetails.requestedSkills.length > 0) bookingSkillsRaw.push(...latestBooking.patientDetails.requestedSkills);
>>>>>>> d0a614d648637c5e597c6a976086e6f3a148ec13
                    }
                }
            }
        }
<<<<<<< HEAD
    }

    // 2. Resolve from Enquiry
    if (enquiryId && (!latitude || !serviceId || requestedSkills.length === 0)) {
        const enquiry = await Enquiry.findById(enquiryId).populate("service").populate("skills");
        if (enquiry) {
            serviceId = serviceId || enquiry.service?._id || enquiry.service;
            preferredStaff = preferredStaff || enquiry.preferredStaff;
            patientHeight = patientHeight || enquiry.height;
            patientWeight = patientWeight || enquiry.weight;
            city = city || enquiry.city;

            if (enquiry.requestedSkills && enquiry.requestedSkills.length > 0) {
                requestedSkills = Array.from(new Set([...requestedSkills, ...enquiry.requestedSkills]));
            }
            if (enquiry.skills && enquiry.skills.length > 0) {
                const skillNames = enquiry.skills.map(s => s.name || s);
                requestedSkills = Array.from(new Set([...requestedSkills, ...skillNames]));
            }

            if (!latitude && enquiry.location?.latitude) {
                latitude = enquiry.location.latitude;
                longitude = enquiry.location.longitude;
            } else if (!latitude && (enquiry.address || enquiry.city)) {
                try {
                    const coords = await convertAddressToCordinate(`${enquiry.address || ''} ${enquiry.city || ''} ${enquiry.pincode || ''}`.trim());
                    if (coords && coords.latitude) {
                        latitude = coords.latitude;
                        longitude = coords.longitude;
                    }
                } catch (e) {
                    console.warn("[Matcher] Geocoding error for Enquiry:", e.message);
                }
            }
        }
    }

    // 3. Resolve from Phone
    if (phone && (!latitude || !serviceId)) {
        const client = await Client.findOne({ phone: phone.trim() });
        if (client) {
            city = city || client.city;
            if (!latitude && client.latitude && client.longitude) {
                latitude = Number(client.latitude);
                longitude = Number(client.longitude);
            }
        }

        // Find latest Enquiry or JobCard for this phone
        const latestEnquiry = await Enquiry.findOne({ phone: phone.trim() }).sort({ createdAt: -1 });
        if (latestEnquiry) {
            serviceId = serviceId || latestEnquiry.service;
            preferredStaff = preferredStaff || latestEnquiry.preferredStaff;
            patientHeight = patientHeight || latestEnquiry.height;
            patientWeight = patientWeight || latestEnquiry.weight;
            if (latestEnquiry.requestedSkills?.length > 0) {
                requestedSkills = Array.from(new Set([...requestedSkills, ...latestEnquiry.requestedSkills]));
            }
            if (!latitude && latestEnquiry.location?.latitude) {
                latitude = latestEnquiry.location.latitude;
                longitude = latestEnquiry.location.longitude;
            }
        }
    }

    // 4. Resolve from User ID
    if (userId && (!latitude || !serviceId)) {
        const client = await Client.findById(userId);
        if (client) {
            city = city || client.city;
            if (!latitude && client.latitude && client.longitude) {
                latitude = Number(client.latitude);
                longitude = Number(client.longitude);
            }
        }
    }

    // Normalize requestedSkills if provided as comma-separated string
    if (typeof requestedSkills === "string") {
        requestedSkills = requestedSkills.split(",").map(s => s.trim()).filter(Boolean);
    }

    return {
        latitude: latitude ? Number(latitude) : null,
        longitude: longitude ? Number(longitude) : null,
        serviceId: serviceId ? String(serviceId) : null,
        preferredStaff: preferredStaff ? String(preferredStaff).toLowerCase() : null,
        patientHeight: patientHeight ? Number(patientHeight) : null,
        patientWeight: patientWeight ? Number(patientWeight) : null,
        requestedSkills,
        city: city ? String(city).trim() : null
    };
}

/**
 * Main matchmaking algorithm.
 */
async function matchWorkers(filterParams) {
    const context = await resolveBookingContext(filterParams);

    const radius = filterParams.radius !== undefined && filterParams.radius !== "" ? Number(filterParams.radius) : 10;
    const filterBusy = filterParams.filterBusy === true || filterParams.filterBusy === "true";
    const matchGender = filterParams.matchGender === true || filterParams.matchGender === "true";
    const matchHeightCapacity = filterParams.matchHeightCapacity === true || filterParams.matchHeightCapacity === "true";
    const matchWeightCapacity = filterParams.matchWeightCapacity === true || filterParams.matchWeightCapacity === "true";
    const matchSkills = filterParams.matchSkills === true || filterParams.matchSkills === "true";

    // 1. Build initial MongoDB query
    const query = {
        isActive: true,
    };

    if (filterBusy) {
        query.isBusy = false;
    }

    if (context.serviceId) {
        try {
            query.services = new mongoose.Types.ObjectId(context.serviceId);
        } catch (e) {
            // If invalid objectId, skip service query filter
        }
    }

    // Fetch workers with populated skills
    const workers = await Worker.find(query)
        .populate("skills")
        .populate("services", "name serviceType")
        .lean();

    if (!workers || workers.length === 0) {
        return [];
    }

    // 2. Fetch latest GPS coordinates for all candidate workers from LocationLog
    const workerIds = workers.map(w => w._id);
    const latestLogs = await LocationLog.aggregate([
        { $match: { targetId: { $in: workerIds }, targetType: "worker" } },
        { $sort: { createdAt: -1 } },
        {
            $group: {
                _id: "$targetId",
                latitude: { $first: "$latitude" },
                longitude: { $first: "$longitude" },
                updatedAt: { $first: "$createdAt" }
            }
        }
    ]);

    const locationMap = new Map();
    latestLogs.forEach(log => {
        locationMap.set(String(log._id), { latitude: log.latitude, longitude: log.longitude });
    });

    // 3. Normalization helper for skill names
    const normalizeSkill = (s) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

    const requestedSkillNorms = (context.requestedSkills || []).map(normalizeSkill);

    // 4. Score and filter candidates
    const matchedList = [];

    for (const worker of workers) {
        // --- Gender Filter ---
        if (matchGender && context.preferredStaff && context.preferredStaff !== "any") {
            const workerGender = (worker.gender || "").toLowerCase();
            if (workerGender !== context.preferredStaff) {
                continue; // Exclude non-matching gender
            }
        }

        // --- Height Capacity Filter ---
        if (matchHeightCapacity && context.patientHeight) {
            const workerCap = worker.hightcapitity || worker.height || 0;
            if (workerCap > 0 && workerCap < context.patientHeight) {
                continue;
            }
        }

        // --- Weight Capacity Filter ---
        if (matchWeightCapacity && context.patientWeight) {
            const workerWeightCap = worker.weightcapacity || worker.weight || 0;
            if (workerWeightCap > 0 && workerWeightCap < context.patientWeight) {
                continue;
            }
        }

        // --- Location & Distance Calculation ---
        let distanceKm = null;
        const workerLoc = locationMap.get(String(worker._id));
        let workerLat = workerLoc?.latitude;
        let workerLng = workerLoc?.longitude;

        if (context.latitude && context.longitude) {
            if (workerLat && workerLng) {
                distanceKm = calculateDistance(context.latitude, context.longitude, workerLat, workerLng);
            }

            // Radius Filtering
            if (radius > 0 && distanceKm !== null && distanceKm > radius) {
                continue; // Exclude workers outside the requested radius
            }
        }

        // --- Skills Matching Calculation ---
        const workerSkills = (worker.skills || []).map(s => typeof s === "object" ? (s.name || "") : s);
        const workerSkillNorms = workerSkills.map(normalizeSkill);

        let matchedSkillsCount = 0;
        const matchedSkills = [];
        const missingSkills = [];

        (context.requestedSkills || []).forEach(reqSkill => {
            const norm = normalizeSkill(reqSkill);
            const found = workerSkillNorms.includes(norm);
            if (found) {
                matchedSkillsCount++;
                matchedSkills.push(reqSkill);
            } else {
                missingSkills.push(reqSkill);
            }
        });

        const totalReqSkills = context.requestedSkills.length;
        const skillMatchRatio = totalReqSkills > 0 ? (matchedSkillsCount / totalReqSkills) : 1;

        // Strict skill matching toggle: must have 100% of requested skills
        if (matchSkills && totalReqSkills > 0 && skillMatchRatio < 1) {
            continue;
        }

        // --- Multi-Factor Score Calculation (0 - 100%) ---
        let skillScore = skillMatchRatio * 40; // 40 points max

        let distanceScore = 30; // 30 points max
        if (distanceKm !== null && radius > 0) {
            distanceScore = Math.max(0, 30 * (1 - (distanceKm / (radius * 1.2))));
        } else if (distanceKm !== null) {
            distanceScore = Math.max(0, 30 * (1 - (distanceKm / 50)));
        }

        let availabilityScore = 0; // 15 points max
        if (!worker.isBusy) availabilityScore += 10;
        if (worker.isOnline) availabilityScore += 5;

        let genderScore = 0; // 10 points max
        if (context.preferredStaff && context.preferredStaff !== "any") {
            if ((worker.gender || "").toLowerCase() === context.preferredStaff) {
                genderScore = 10;
            }
        } else {
            genderScore = 10; // Neutral
        }

        let capacityScore = 5; // 5 points max
        if (context.patientHeight && (worker.hightcapitity || worker.height)) {
            if ((worker.hightcapitity || worker.height) < context.patientHeight) capacityScore -= 2.5;
        }
        if (context.patientWeight && (worker.weightcapacity || worker.weight)) {
            if ((worker.weightcapacity || worker.weight) < context.patientWeight) capacityScore -= 2.5;
        }

        const totalScore = Math.min(100, Math.round(skillScore + distanceScore + availabilityScore + genderScore + capacityScore));

        matchedList.push({
            ...worker,
            distanceKm,
            matchScore: totalScore,
            matchedSkills,
            missingSkills,
            matchBreakdown: {
                skillScore: Math.round(skillScore),
                distanceScore: Math.round(distanceScore),
                availabilityScore,
                genderScore,
                capacityScore: Math.max(0, capacityScore),
                skillsMatchPercent: Math.round(skillMatchRatio * 100)
            }
        });
    }

    // 5. Sort candidates descending by matchScore, then ascending by distanceKm
    matchedList.sort((a, b) => {
        if (b.matchScore !== a.matchScore) {
            return b.matchScore - a.matchScore;
        }
        if (a.distanceKm !== null && b.distanceKm !== null) {
            return a.distanceKm - b.distanceKm;
        }
        return 0;
    });

    return matchedList;
}

module.exports = {
    matchWorkers,
    calculateDistance,
    resolveBookingContext
=======

        // 4. If coordinates still missing, try geocoding address
        if ((!userLatitude || !userLongitude) && (patientAddress || patientCity)) {
            const fullAddr = [patientAddress, patientCity, patientPincode].filter(Boolean).join(", ");
            try {
                const geo = await convertAddressToCordinate(fullAddr);
                if (geo && geo.latitude && geo.longitude) {
                    userLatitude = parseFloat(geo.latitude);
                    userLongitude = parseFloat(geo.longitude);
                }
            } catch (geoErr) {
                console.warn("[WorkerMatching] Geocoding fallback failed for:", fullAddr, geoErr.message);
            }
        }

        // Normalize booking skills
        const normalizedSkillsData = await normalizeBookingSkills(bookingSkillsRaw);
        const targetSkillObjectIds = normalizedSkillsData.skills || [];
        const targetSkillNames = normalizedSkillsData.requestedSkills || [];
        const targetSkillIdStrs = targetSkillObjectIds.map(id => id.toString());
        const totalReqSkills = targetSkillNames.length;
        const isMatchSkills = matchSkills === undefined || matchSkills === null ? true : (matchSkills === true || matchSkills === 'true');


        // 5. Build MongoDB Query for Workers
        const workerQuery = {
            isActive: true
        };

        if (resolvedServiceId) {
            workerQuery.services = new mongoose.Types.ObjectId(resolvedServiceId);
        }

        // isBusy filter (if 12-hour, we evaluate overlap in memory; otherwise query directly)
        const isFilterBusy = filterBusy === true || filterBusy === 'true';
        if (isFilterBusy && !is12Hour) {
            workerQuery.isBusy = false;
        }

        // Preferred Staff Gender filter
        const isMatchGender = matchGender === true || matchGender === 'true';
        if (isMatchGender && preferredStaff) {
            const cleanPref = preferredStaff.toLowerCase().trim();
            if (["male", "female"].includes(cleanPref)) {
                workerQuery.gender = cleanPref;
            }
        }

        // Height capacity filter
        const isMatchHeight = matchHeightCapacity === true || matchHeightCapacity === 'true';
        if (isMatchHeight && patientHeight && !isNaN(patientHeight)) {
            workerQuery.hightcapitity = { $gte: Number(patientHeight) };
        }

        // Weight capacity filter
        const isMatchWeight = matchWeightCapacity === true || matchWeightCapacity === 'true';
        if (isMatchWeight && patientWeight && !isNaN(patientWeight)) {
            workerQuery.weightcapacity = { $gte: Number(patientWeight) };
        }

        // Query active workers
        const candidates = await Worker.find(workerQuery)
            .select("-refreshToken -otp -otpExpires -documents -__v")
            .populate("services", "name serviceType")
            .populate("skills", "name category")
            .lean();

        if (candidates.length === 0) {
            return {
                bookingInfo: {
                    jobCardId: linkedJobCardId || null,
                    userId: clientDoc?._id?.toString() || userId || null,
                    phone: clientDoc?.phone || phone || null,
                    enquiryId: enquiryId || null,
                    patientName,
                    address: patientAddress,
                    city: patientCity,
                    coordinates: (userLatitude && userLongitude) ? { latitude: userLatitude, longitude: userLongitude } : null,
                    service: resolvedServiceId ? { id: resolvedServiceId, name: serviceName, type: serviceType } : null,
                    patientSpecs: { height: patientHeight, weight: patientWeight, preferredStaff },
                    requiredSkills: targetSkillNames,
                    requiredSkillIds: targetSkillIdStrs
                },
                filtersApplied: {
                    radiusKm: radius ? parseFloat(radius) : null,
                    filterBusy: isFilterBusy,
                    matchGender: isMatchGender,
                    matchHeightCapacity: isMatchHeight,
                    matchWeightCapacity: isMatchWeight,
                    matchSkills: isMatchSkills,
                    requiredSkillsCount: totalReqSkills,
                    is12HourShift: is12Hour
                },
                pagination: {
                    total: 0,
                    page: parseInt(page, 10) || 1,
                    limit: parseInt(limit, 10) || 50,
                    pages: 1
                },
                totalMatched: 0,
                workers: []
            };
        }

        // 6. Handle 12-hour overlap check if applicable
        let availableCandidates = candidates;
        if (isFilterBusy && is12Hour && checkInTime && checkOutTime) {
            const checkInMins = calculateTotalMinutes(checkInTime);
            const checkOutMins = calculateTotalMinutes(checkOutTime);

            availableCandidates = candidates.filter(worker => {
                if (worker.isBusy && (!worker.workerBookingSlot || worker.workerBookingSlot.length === 0)) {
                    return false;
                }
                const slots = worker.workerBookingSlot || [];
                const hasOverlap = slots.some(slot => checkSlotOverlap(checkInMins, checkOutMins, slot.from, slot.to));
                return !hasOverlap;
            });
        }

        // 7. Batch fetch latest LocationLog for real-time location
        const candidateIds = availableCandidates.map(w => w._id);
        const latestLogs = await LocationLog.aggregate([
            { $match: { targetId: { $in: candidateIds }, targetType: 'Worker' } },
            { $sort: { createdAt: -1 } },
            {
                $group: {
                    _id: "$targetId",
                    latitude: { $first: "$latitude" },
                    longitude: { $first: "$longitude" },
                    address: { $first: "$address" },
                    timestamp: { $first: "$createdAt" }
                }
            }
        ]);
        const logMap = new Map(latestLogs.map(l => [l._id.toString(), l]));

        // 8. Distance calculation and metadata compilation
        const radiusKm = radius ? parseFloat(radius) : null;
        const processedWorkers = [];

        for (const worker of availableCandidates) {
            const workerIdStr = worker._id.toString();
            const logEntry = logMap.get(workerIdStr);

            // Skill matching evaluation
            const workerSkillIds = (worker.skills || []).map(s => (s && s._id ? s._id.toString() : s ? s.toString() : "")).filter(Boolean);
            const workerSkillNames = (worker.skills || []).map(s => (s && s.name ? s.name : "").toLowerCase().trim()).filter(Boolean);
            const workerSkillIdSet = new Set(workerSkillIds);
            const workerSkillNameSet = new Set(workerSkillNames);

            const matchedSkills = [];
            const missingSkills = [];

            for (let i = 0; i < targetSkillNames.length; i++) {
                const reqName = targetSkillNames[i];
                const reqId = targetSkillIdStrs[i] || null;

                const isMatched = (reqId && workerSkillIdSet.has(reqId)) ||
                                  (reqName && workerSkillNameSet.has(reqName.toLowerCase().trim()));

                if (isMatched) {
                    matchedSkills.push(reqName);
                } else {
                    missingSkills.push(reqName);
                }
            }

            const totalMatchedSkills = matchedSkills.length;
            const isFullSkillMatch = totalReqSkills === 0 || (missingSkills.length === 0 && totalMatchedSkills === totalReqSkills);
            const skillMatchScore = totalReqSkills > 0 ? Math.round((totalMatchedSkills / totalReqSkills) * 100) : 100;

            // Extra filter check: when matchSkills is enabled and skills were selected in booking,
            // worker must have ALL requested skills (full match)!
            if (isMatchSkills && totalReqSkills > 0 && !isFullSkillMatch) {
                continue; // Exclude worker who does not have full match of all required skills
            }

            let wLat = null;
            let wLng = null;
            let locSource = "profile";
            let locAddress = worker.address || worker.city || "";

            if (logEntry && logEntry.latitude !== undefined && logEntry.longitude !== undefined) {
                wLat = parseFloat(logEntry.latitude);
                wLng = parseFloat(logEntry.longitude);
                locSource = "LocationLog";
                if (logEntry.address) locAddress = logEntry.address;
            } else if (worker.latitude && worker.longitude) {
                wLat = parseFloat(worker.latitude);
                wLng = parseFloat(worker.longitude);
                locSource = "profile";
            }

            let distanceMeters = null;
            let distanceKm = null;

            if (userLatitude && userLongitude && wLat && wLng) {
                distanceMeters = getDistance(userLatitude, userLongitude, wLat, wLng);
                distanceKm = parseFloat((distanceMeters / 1000).toFixed(2));
            }

            // Radius filter check
            if (radiusKm && radiusKm > 0) {
                if (distanceKm === null || distanceKm > radiusKm) {
                    continue; // Exclude worker outside requested radius
                }
            }

            // Capacity evaluation
            const hCapacity = worker.hightcapitity ? Number(worker.hightcapitity) : null;
            const wCapacity = worker.weightcapacity ? Number(worker.weightcapacity) : null;
            const heightMatch = (patientHeight && hCapacity) ? (hCapacity >= patientHeight) : null;
            const weightMatch = (patientWeight && wCapacity) ? (wCapacity >= patientWeight) : null;
            const genderMatch = preferredStaff ? (worker.gender?.toLowerCase() === preferredStaff.toLowerCase()) : null;

            // Badges
            const badges = [];
            if (distanceKm !== null) badges.push(`${distanceKm} km away`);
            if (genderMatch === true) badges.push("Gender Match");
            if (heightMatch === true) badges.push("Height Capacity OK");
            if (weightMatch === true) badges.push("Weight Capacity OK");
            if (totalReqSkills > 0) {
                if (isFullSkillMatch) {
                    badges.push("All Skills Matched (100%)");
                } else {
                    badges.push(`${totalMatchedSkills}/${totalReqSkills} Skills Matched`);
                }
            }
            if (!worker.isBusy) badges.push("Available Now");

            processedWorkers.push({
                _id: worker._id,
                workerId: worker.workerId || "",
                name: worker.name,
                phone: worker.phone,
                photo: worker.photo,
                gender: worker.gender,
                dob: worker.dob,
                city: worker.city,
                experience: worker.experience,
                applyingFor: worker.applyingFor,
                services: worker.services || [],
                skills: worker.skills || [],
                skillsMatched: {
                    isFullMatch: isFullSkillMatch,
                    matchScore: skillMatchScore,
                    matchedCount: totalMatchedSkills,
                    requiredCount: totalReqSkills,
                    matchedSkills,
                    missingSkills
                },
                isBusy: worker.isBusy || false,
                isOnline: worker.isOnline || false,
                distance: distanceKm !== null ? {
                    meters: Math.round(distanceMeters),
                    km: distanceKm,
                    formatted: `${distanceKm} km away`
                } : null,
                location: {
                    latitude: wLat,
                    longitude: wLng,
                    address: locAddress,
                    source: locSource
                },
                capacities: {
                    heightCapacity: hCapacity,
                    weightCapacity: wCapacity,
                    patientHeight,
                    patientWeight,
                    heightMatch,
                    weightMatch
                },
                badges
            });
        }

        // 9. Sort: Closest distance first, workers with known distance prioritized
        processedWorkers.sort((a, b) => {
            if (a.distance && b.distance) {
                if (a.distance.km !== b.distance.km) {
                    return a.distance.km - b.distance.km;
                }
            } else if (a.distance && !b.distance) {
                return -1;
            } else if (!a.distance && b.distance) {
                return 1;
            }
            // Secondary sort: workers with higher skill match score first
            if ((b.skillsMatched?.matchScore || 0) !== (a.skillsMatched?.matchScore || 0)) {
                return (b.skillsMatched?.matchScore || 0) - (a.skillsMatched?.matchScore || 0);
            }
            return 0;
        });

        const totalMatched = processedWorkers.length;
        const pageNum = parseInt(page, 10) || 1;
        const limitNum = parseInt(limit, 10) || 50;
        const paginatedWorkers = processedWorkers.slice((pageNum - 1) * limitNum, pageNum * limitNum);

        return {
            bookingInfo: {
                jobCardId: linkedJobCardId || null,
                userId: clientDoc?._id?.toString() || userId || null,
                phone: clientDoc?.phone || phone || null,
                enquiryId: enquiryId || null,
                patientName,
                address: patientAddress,
                city: patientCity,
                coordinates: (userLatitude && userLongitude) ? { latitude: userLatitude, longitude: userLongitude } : null,
                service: resolvedServiceId ? { id: resolvedServiceId, name: serviceName, type: serviceType } : null,
                patientSpecs: {
                    height: patientHeight,
                    weight: patientWeight,
                    preferredStaff
                },
                requiredSkills: targetSkillNames,
                requiredSkillIds: targetSkillIdStrs
            },
            filtersApplied: {
                radiusKm,
                filterBusy: isFilterBusy,
                matchGender: isMatchGender,
                matchHeightCapacity: isMatchHeight,
                matchWeightCapacity: isMatchWeight,
                matchSkills: isMatchSkills,
                requiredSkillsCount: totalReqSkills,
                is12HourShift: is12Hour
            },
            pagination: {
                total: totalMatched,
                page: pageNum,
                limit: limitNum,
                pages: Math.ceil(totalMatched / limitNum) || 1
            },
            totalMatched,
            workers: paginatedWorkers
        };

    } catch (error) {
        console.error("Error in findMatchedWorkersForBooking:", error);
        throw error;
    }
};

module.exports = {
    findMatchedWorkersForBooking
>>>>>>> d0a614d648637c5e597c6a976086e6f3a148ec13
};
