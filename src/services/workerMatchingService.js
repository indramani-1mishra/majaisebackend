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

        // 1. Load JobCard Context if provided
        if (jobCardId) {
            const safeJobCardId = typeof jobCardId === 'string' ? jobCardId.trim() : jobCardId;
            const jobCard = await JobCard.findById(safeJobCardId)
                .populate("serviceDetails.service")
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
            }
        }

        // 2. Load Enquiry Context if provided (and no jobCardId yet)
        if (enquiryId && !linkedJobCardId) {
            const safeEnquiryId = typeof enquiryId === 'string' ? enquiryId.trim() : enquiryId;
            const enquiry = await Enquiry.findById(safeEnquiryId)
                .populate("service")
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
            .populate("skills", "name")
            .lean();

        if (candidates.length === 0) {
            return {
                bookingInfo: {
                    patientName,
                    address: patientAddress,
                    city: patientCity,
                    coordinates: (userLatitude && userLongitude) ? { latitude: userLatitude, longitude: userLongitude } : null,
                    service: resolvedServiceId ? { id: resolvedServiceId, name: serviceName, type: serviceType } : null,
                    patientSpecs: { height: patientHeight, weight: patientWeight, preferredStaff }
                },
                filtersApplied: {
                    radiusKm: radius ? parseFloat(radius) : null,
                    filterBusy: isFilterBusy,
                    matchGender: isMatchGender,
                    matchHeightCapacity: isMatchHeight,
                    matchWeightCapacity: isMatchWeight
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
                return a.distance.km - b.distance.km;
            }
            if (a.distance && !b.distance) return -1;
            if (!a.distance && b.distance) return 1;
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
                }
            },
            filtersApplied: {
                radiusKm,
                filterBusy: isFilterBusy,
                matchGender: isMatchGender,
                matchHeightCapacity: isMatchHeight,
                matchWeightCapacity: isMatchWeight,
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
};
