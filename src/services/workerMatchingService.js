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
 * Helper to parse boolean values from string/boolean parameters with a fallback default.
 */
const parseBool = (val, defaultVal = true) => {
    if (val === undefined || val === null || val === '') return defaultVal;
    if (typeof val === 'boolean') return val;
    const s = String(val).toLowerCase().trim();
    if (s === 'true' || s === '1' || s === 'yes') return true;
    if (s === 'false' || s === '0' || s === 'no') return false;
    return defaultVal;
};

/**
 * Core Engine: Shortlist & match workers across 6 sequential, toggleable filter stages:
 * Stage 1: Service
 * Stage 2: Free or Busy
 * Stage 3: Gender
 * Stage 4: Radius
 * Stage 5: Skills
 * Stage 6: Weight & Height Capacity
 */
const findMatchedWorkersForBooking = async (options = {}) => {
    try {
        const {
            jobCardId,
            enquiryId,
            userId,
            phone,
            contextType = (jobCardId ? "jobCard" : enquiryId ? "enquiry" : "custom"),
            limit = 50,
            page = 1
        } = options;

        // --- Param Toggles (Admin can select or unselect any option in params) ---
        const isMatchService = parseBool(options.matchService, true);
        const isFilterBusy = parseBool(options.filterBusy, true);
        const isMatchGender = parseBool(options.matchGender, true);
        const isMatchRadius = parseBool(options.matchRadius, true);
        const isMatchSkills = parseBool(options.matchSkills, true);
        const isMatchCapacity = parseBool(options.matchCapacity, false);
        const isMatchHeight = parseBool(options.matchHeightCapacity, isMatchCapacity);
        const isMatchWeight = parseBool(options.matchWeightCapacity, isMatchCapacity);

        // Radius configuration (default 10 km if enabled)
        let radiusKm = null;
        if (isMatchRadius) {
            if (options.radius !== undefined && options.radius !== null && options.radius !== '') {
                const parsedRadius = parseFloat(options.radius);
                radiusKm = !isNaN(parsedRadius) && parsedRadius > 0 ? parsedRadius : null;
            } else {
                radiusKm = 10; // Default 10km radius
            }
        }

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
        let linkedEnquiryId = enquiryId || null;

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
                linkedEnquiryId = enquiry._id.toString();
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

                // Check direct location fields on enquiry
                if (!userLatitude && enquiry.location?.latitude && enquiry.location?.longitude) {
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

            // Auto-find customer's latest booking if no jobCard or enquiry was explicitly passed
            if (!linkedJobCardId && !linkedEnquiryId) {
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

                    if (bookingSkillsRaw.length === 0) {
                        if (latestBooking.skills && latestBooking.skills.length > 0) bookingSkillsRaw.push(...latestBooking.skills);
                        if (latestBooking.requestedSkills && latestBooking.requestedSkills.length > 0) bookingSkillsRaw.push(...latestBooking.requestedSkills);
                        if (latestBooking.patientDetails?.skills && latestBooking.patientDetails.skills.length > 0) bookingSkillsRaw.push(...latestBooking.patientDetails.skills);
                        if (latestBooking.patientDetails?.requestedSkills && latestBooking.patientDetails.requestedSkills.length > 0) bookingSkillsRaw.push(...latestBooking.patientDetails.requestedSkills);
                    }
                }
            }
        }

        // 4. Address Geocoding Fallback if coordinates are still missing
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

        // --- Funnel Metrics Tracking ---
        const totalActiveWorkers = await Worker.countDocuments({ isActive: true });
        const funnel = {
            initialActiveWorkers: totalActiveWorkers,
            afterService: 0,
            afterFreeBusy: 0,
            afterGender: 0,
            afterRadius: 0,
            afterSkills: 0,
            afterCapacity: 0,
            finalMatchedCount: 0
        };

        // =========================================================================
        // STAGE 1: Service Matching
        // =========================================================================
        let stage1Query = { isActive: true };
        if (isMatchService && resolvedServiceId && mongoose.isValidObjectId(resolvedServiceId)) {
            stage1Query.services = new mongoose.Types.ObjectId(resolvedServiceId);
        }

        let stage1Candidates = await Worker.find(stage1Query)
            .select("-refreshToken -otp -otpExpires -documents -__v")
            .populate("services", "name serviceType")
            .populate("skills", "name category")
            .lean();

        funnel.afterService = stage1Candidates.length;

        // =========================================================================
        // STAGE 2: Free or Busy (Availability) Matching
        // =========================================================================
        let stage2Candidates = stage1Candidates;
        if (isFilterBusy) {
            if (is12Hour && checkInTime && checkOutTime) {
                const checkInMins = calculateTotalMinutes(checkInTime);
                const checkOutMins = calculateTotalMinutes(checkOutTime);

                stage2Candidates = stage1Candidates.filter(worker => {
                    if (!worker.isBusy) return true;
                    if (!worker.workerBookingSlot || worker.workerBookingSlot.length === 0) return false;
                    const slots = worker.workerBookingSlot || [];
                    const hasOverlap = slots.some(slot => checkSlotOverlap(checkInMins, checkOutMins, slot.from, slot.to));
                    return !hasOverlap;
                });
            } else {
                stage2Candidates = stage1Candidates.filter(worker => !worker.isBusy);
            }
        }
        funnel.afterFreeBusy = stage2Candidates.length;

        // =========================================================================
        // STAGE 3: Gender Matching
        // =========================================================================
        let stage3Candidates = stage2Candidates;
        const cleanPrefStaff = preferredStaff ? preferredStaff.toLowerCase().trim() : "";
        if (isMatchGender && cleanPrefStaff && ["male", "female"].includes(cleanPrefStaff)) {
            stage3Candidates = stage2Candidates.filter(worker =>
                (worker.gender || "").toLowerCase().trim() === cleanPrefStaff
            );
        }
        funnel.afterGender = stage3Candidates.length;

        // =========================================================================
        // STAGE 4: Radius / Distance Matching
        // =========================================================================
        // Batch fetch latest LocationLogs for candidates surviving Stage 3
        const candidateIds = stage3Candidates.map(w => w._id);
        const latestLogs = candidateIds.length > 0 ? await LocationLog.aggregate([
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
        ]) : [];
        const logMap = new Map(latestLogs.map(l => [l._id.toString(), l]));

        // Calculate distances for all candidates
        const hasOriginCoords = !!(userLatitude && userLongitude);
        stage3Candidates.forEach(worker => {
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

            if (hasOriginCoords && wLat && wLng) {
                distanceMeters = getDistance(userLatitude, userLongitude, wLat, wLng);
                distanceKm = parseFloat((distanceMeters / 1000).toFixed(2));
            }

            worker._calcDistance = {
                meters: distanceMeters !== null ? Math.round(distanceMeters) : null,
                km: distanceKm,
                formatted: distanceKm !== null ? `${distanceKm} km away` : "Distance unknown"
            };
            worker._calcLocation = {
                latitude: wLat,
                longitude: wLng,
                address: locAddress,
                source: locSource
            };
        });

        let stage4Candidates = stage3Candidates;
        if (isMatchRadius && radiusKm && hasOriginCoords) {
            stage4Candidates = stage3Candidates.filter(worker => {
                const distKm = worker._calcDistance?.km;
                return distKm !== null && distKm !== undefined && distKm <= radiusKm;
            });
        }
        funnel.afterRadius = stage4Candidates.length;

        // =========================================================================
        // STAGE 5: Skills Matching
        // =========================================================================
        stage4Candidates.forEach(worker => {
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

            worker._calcSkills = {
                isFullMatch: isFullSkillMatch,
                matchScore: skillMatchScore,
                matchedCount: totalMatchedSkills,
                requiredCount: totalReqSkills,
                matchedSkills,
                missingSkills
            };
        });

        let stage5Candidates = stage4Candidates;
        if (isMatchSkills && totalReqSkills > 0) {
            stage5Candidates = stage4Candidates.filter(worker => worker._calcSkills?.isFullMatch === true);
        }
        funnel.afterSkills = stage5Candidates.length;

        // =========================================================================
        // STAGE 6: Weight & Height Capacity Matching
        // =========================================================================
        stage5Candidates.forEach(worker => {
            const hCapacity = worker.hightcapitity ? Number(worker.hightcapitity) : null;
            const wCapacity = worker.weightcapacity ? Number(worker.weightcapacity) : null;
            const heightMatch = (patientHeight && hCapacity) ? (hCapacity >= patientHeight) : null;
            const weightMatch = (patientWeight && wCapacity) ? (wCapacity >= patientWeight) : null;

            worker._calcCapacity = {
                heightCapacity: hCapacity,
                weightCapacity: wCapacity,
                patientHeight,
                patientWeight,
                heightMatch,
                weightMatch
            };
        });

        let stage6Candidates = stage5Candidates;
        if (isMatchHeight || isMatchWeight) {
            stage6Candidates = stage5Candidates.filter(worker => {
                const cap = worker._calcCapacity;
                if (isMatchHeight && patientHeight && cap.heightMatch === false) return false;
                if (isMatchWeight && patientWeight && cap.weightMatch === false) return false;
                return true;
            });
        }
        funnel.afterCapacity = stage6Candidates.length;
        funnel.finalMatchedCount = stage6Candidates.length;

        // =========================================================================
        // Build Worker Response Cards & Badges
        // =========================================================================
        const processedWorkers = stage6Candidates.map(worker => {
            const distanceObj = worker._calcDistance?.meters !== null ? worker._calcDistance : null;
            const locObj = worker._calcLocation;
            const skillsObj = worker._calcSkills || { isFullMatch: true, matchScore: 100, matchedCount: 0, requiredCount: 0, matchedSkills: [], missingSkills: [] };
            const capObj = worker._calcCapacity || {};

            const genderMatch = cleanPrefStaff ? (worker.gender?.toLowerCase() === cleanPrefStaff) : null;

            const badges = [];
            if (distanceObj?.km !== null && distanceObj?.km !== undefined) badges.push(`${distanceObj.km} km away`);
            if (genderMatch === true) badges.push("Gender Match");
            if (capObj.heightMatch === true) badges.push("Height Capacity OK");
            if (capObj.weightMatch === true) badges.push("Weight Capacity OK");
            if (totalReqSkills > 0) {
                if (skillsObj.isFullMatch) {
                    badges.push("All Skills Matched (100%)");
                } else {
                    badges.push(`${skillsObj.matchedCount}/${totalReqSkills} Skills Matched`);
                }
            }
            if (!worker.isBusy) badges.push("Available Now");

            return {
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
                skillsMatched: skillsObj,
                isBusy: worker.isBusy || false,
                isOnline: worker.isOnline || false,
                distance: distanceObj,
                location: locObj,
                capacities: capObj,
                badges
            };
        });

        // Sort: Closest distance first, then higher skill match score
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
            if ((b.skillsMatched?.matchScore || 0) !== (a.skillsMatched?.matchScore || 0)) {
                return (b.skillsMatched?.matchScore || 0) - (a.skillsMatched?.matchScore || 0);
            }
            return 0;
        });

        const totalMatched = processedWorkers.length;
        const pageNum = parseInt(page, 10) || 1;
        const limitNum = parseInt(limit, 10) || 50;
        const paginatedWorkers = processedWorkers.slice((pageNum - 1) * limitNum, pageNum * limitNum);

        // Filter Pipeline details showing state of all 6 filters
        const filterPipeline = [
            {
                step: 1,
                filter: "service",
                enabled: isMatchService && !!resolvedServiceId,
                status: isMatchService ? (resolvedServiceId ? "ACTIVE" : "NO_SERVICE_SPECIFIED") : "UNSELECTED",
                details: isMatchService && resolvedServiceId ? `Matched service: ${serviceName || resolvedServiceId}` : (isMatchService ? "No service linked" : "Bypassed by admin (?matchService=false)"),
                passedCount: funnel.afterService
            },
            {
                step: 2,
                filter: "freeBusy",
                enabled: isFilterBusy,
                status: isFilterBusy ? "ACTIVE" : "UNSELECTED",
                details: isFilterBusy ? (is12Hour ? "12-hour shift timeslot overlap checked" : "Busy workers excluded (isBusy: false)") : "Bypassed by admin (?filterBusy=false)",
                passedCount: funnel.afterFreeBusy
            },
            {
                step: 3,
                filter: "gender",
                enabled: isMatchGender && !!cleanPrefStaff,
                status: isMatchGender ? (cleanPrefStaff ? "ACTIVE" : "NO_GENDER_PREFERENCE") : "UNSELECTED",
                details: isMatchGender && cleanPrefStaff ? `Filtered for gender: ${cleanPrefStaff}` : (isMatchGender ? "No preferred gender" : "Bypassed by admin (?matchGender=false)"),
                passedCount: funnel.afterGender
            },
            {
                step: 4,
                filter: "radius",
                enabled: isMatchRadius && radiusKm !== null && hasOriginCoords,
                status: isMatchRadius ? (hasOriginCoords ? "ACTIVE" : "NO_COORDINATES") : "UNSELECTED",
                details: isMatchRadius && radiusKm && hasOriginCoords ? `Within ${radiusKm} km radius` : (isMatchRadius && !hasOriginCoords ? "Missing coordinates, distance not constrained" : "Bypassed by admin (?matchRadius=false)"),
                passedCount: funnel.afterRadius
            },
            {
                step: 5,
                filter: "skills",
                enabled: isMatchSkills && totalReqSkills > 0,
                status: isMatchSkills ? (totalReqSkills > 0 ? "ACTIVE" : "NO_SKILLS_REQUIRED") : "UNSELECTED",
                details: isMatchSkills && totalReqSkills > 0 ? `Enforced 100% full match for ${totalReqSkills} required skill(s)` : (isMatchSkills ? "No skills required for this booking" : "Bypassed by admin (?matchSkills=false)"),
                passedCount: funnel.afterSkills
            },
            {
                step: 6,
                filter: "capacity",
                enabled: (isMatchHeight && !!patientHeight) || (isMatchWeight && !!patientWeight),
                status: (isMatchHeight && !!patientHeight) || (isMatchWeight && !!patientWeight) ? "ACTIVE" : "UNSELECTED",
                details: ((isMatchHeight && patientHeight ? `Min height: ${patientHeight} cm. ` : "") + (isMatchWeight && patientWeight ? `Min weight: ${patientWeight} kg.` : "")).trim() || "Bypassed by admin (?matchCapacity=false)",
                passedCount: funnel.afterCapacity
            }
        ];

        return {
            contextType,
            contextId: linkedJobCardId || linkedEnquiryId || null,
            contextDetails: {
                jobCardId: linkedJobCardId || null,
                enquiryId: linkedEnquiryId || null,
                userId: clientDoc?._id?.toString() || userId || null,
                phone: clientDoc?.phone || phone || null,
                patientName,
                address: patientAddress,
                city: patientCity,
                pincode: patientPincode,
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
            filterPipeline,
            funnel,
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

/**
 * 1. Dedicated Worker Matching for JobCard
 */
const matchWorkersForJobCard = async (jobCardId, options = {}) => {
    if (!jobCardId) {
        const error = new Error("JobCard ID is required");
        error.statusCode = 400;
        throw error;
    }
    const safeJobCardId = typeof jobCardId === 'string' ? jobCardId.trim() : jobCardId;
    const exists = await JobCard.findById(safeJobCardId).select("_id").lean();
    if (!exists) {
        const error = new Error(`JobCard not found with ID: ${safeJobCardId}`);
        error.statusCode = 404;
        throw error;
    }

    return await findMatchedWorkersForBooking({
        ...options,
        jobCardId: safeJobCardId,
        contextType: "jobCard"
    });
};

/**
 * 2. Dedicated Worker Matching for Quick Enquiry
 */
const matchWorkersForQuickEnquiry = async (enquiryId, options = {}) => {
    if (!enquiryId) {
        const error = new Error("Enquiry ID is required");
        error.statusCode = 400;
        throw error;
    }
    const safeEnquiryId = typeof enquiryId === 'string' ? enquiryId.trim() : enquiryId;
    const enquiry = await Enquiry.findById(safeEnquiryId).select("_id enquiryType").lean();
    if (!enquiry) {
        const error = new Error(`Quick Enquiry not found with ID: ${safeEnquiryId}`);
        error.statusCode = 404;
        throw error;
    }

    return await findMatchedWorkersForBooking({
        ...options,
        enquiryId: safeEnquiryId,
        contextType: "quickEnquiry"
    });
};

/**
 * 3. Dedicated Worker Matching for Service Enquiry
 */
const matchWorkersForServiceEnquiry = async (enquiryId, options = {}) => {
    if (!enquiryId) {
        const error = new Error("Enquiry ID is required");
        error.statusCode = 400;
        throw error;
    }
    const safeEnquiryId = typeof enquiryId === 'string' ? enquiryId.trim() : enquiryId;
    const enquiry = await Enquiry.findById(safeEnquiryId).select("_id enquiryType").lean();
    if (!enquiry) {
        const error = new Error(`Service Enquiry not found with ID: ${safeEnquiryId}`);
        error.statusCode = 404;
        throw error;
    }

    return await findMatchedWorkersForBooking({
        ...options,
        enquiryId: safeEnquiryId,
        contextType: "serviceEnquiry"
    });
};

module.exports = {
    findMatchedWorkersForBooking,
    matchWorkers: findMatchedWorkersForBooking,
    matchWorkersForJobCard,
    matchWorkersForQuickEnquiry,
    matchWorkersForServiceEnquiry
};
