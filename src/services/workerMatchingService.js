const mongoose = require("mongoose");
const Worker = require("../modals/workerModel");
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
                if (!userLatitude && enquiry.location?.latitude && enquiry.location?.longitude) {
                    userLatitude = parseFloat(enquiry.location.latitude);
                    userLongitude = parseFloat(enquiry.location.longitude);
                } else if (!userLatitude && enquiry.latitude && enquiry.longitude) {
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
                    }
                }
            }
        }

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
        // Parse 6-Stage Filter Pipeline flags
        const isMatchService = options.matchService === undefined || options.matchService === null 
            ? true 
            : (options.matchService === true || options.matchService === 'true' || options.matchService === 1 || options.matchService === '1');

        const isFilterBusy = filterBusy === undefined || filterBusy === null
            ? true
            : (filterBusy === true || filterBusy === 'true' || filterBusy === 1 || filterBusy === '1');

        const isMatchGender = matchGender === undefined || matchGender === null
            ? true
            : (matchGender === true || matchGender === 'true' || matchGender === 1 || matchGender === '1');

        const isMatchRadius = options.matchRadius === undefined || options.matchRadius === null
            ? true
            : (options.matchRadius === true || options.matchRadius === 'true' || options.matchRadius === 1 || options.matchRadius === '1');

        const isMatchCapacity = options.matchCapacity === true || options.matchCapacity === 'true' || options.matchCapacity === 1 || options.matchCapacity === '1';

        const isMatchHeight = isMatchCapacity || matchHeightCapacity === true || matchHeightCapacity === 'true' || matchHeightCapacity === 1 || matchHeightCapacity === '1';
        const isMatchWeight = isMatchCapacity || matchWeightCapacity === true || matchWeightCapacity === 'true' || matchWeightCapacity === 1 || matchWeightCapacity === '1';

        const isMatchSkills = matchSkills === undefined || matchSkills === null 
            ? true 
            : (matchSkills === true || matchSkills === 'true' || matchSkills === 1 || matchSkills === '1');

        // 5. Build MongoDB Query for Workers
        const workerQuery = {
            isActive: true
        };

        // STAGE 1: Service matching
        if (isMatchService && resolvedServiceId) {
            workerQuery.services = new mongoose.Types.ObjectId(resolvedServiceId);
        }

        // STAGE 2: isBusy filter
        if (isFilterBusy && !is12Hour) {
            workerQuery.isBusy = false;
        }

        // STAGE 3: Preferred Staff Gender filter
        if (isMatchGender && preferredStaff) {
            const cleanPref = preferredStaff.toLowerCase().trim();
            if (["male", "female"].includes(cleanPref)) {
                workerQuery.gender = cleanPref;
            }
        }

        // STAGE 6a: Height capacity filter
        if (isMatchHeight && patientHeight && !isNaN(patientHeight)) {
            workerQuery.hightcapitity = { $gte: Number(patientHeight) };
        }

        // STAGE 6b: Weight capacity filter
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

        // 8.5 Optional search query filtering (by name, phone, workerId, city, or skills)
        const searchQuery = (options.search || options.q || '').toString().trim().toLowerCase();
        if (searchQuery) {
            processedWorkers = processedWorkers.filter((w) => {
                const nameMatch = (w.name || '').toLowerCase().includes(searchQuery);
                const phoneMatch = (w.phone || '').includes(searchQuery);
                const workerIdMatch = (w.workerId || '').toLowerCase().includes(searchQuery);
                const cityMatch = (w.city || '').toLowerCase().includes(searchQuery);
                const skillMatch = (w.skills || []).some((s) =>
                    (typeof s === 'object' ? s.name || '' : s).toLowerCase().includes(searchQuery)
                );
                return nameMatch || phoneMatch || workerIdMatch || cityMatch || skillMatch;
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
        const pageNum = Math.max(1, parseInt(page, 10) || 1);
        const isAll = limit === 0 || limit === '0' || limit === 'all' || limit === 'ALL';
        const limitNum = isAll ? totalMatched : Math.max(1, parseInt(limit, 10) || 20);
        const totalPages = isAll ? 1 : (Math.ceil(totalMatched / limitNum) || 1);
        const paginatedWorkers = isAll ? processedWorkers : processedWorkers.slice((pageNum - 1) * limitNum, pageNum * limitNum);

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
                limit: isAll ? 0 : limitNum,
                pages: totalPages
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
    findMatchedWorkersForBooking,
    matchWorkers: findMatchedWorkersForBooking
};
