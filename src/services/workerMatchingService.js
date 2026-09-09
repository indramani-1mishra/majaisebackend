const mongoose = require("mongoose");
const Worker = require("../modals/workerModel");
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
                    }
                }
            }
        }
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
};
