const workerRepository = require("../repository/workerRepository");
const {
    createWorkerSchema,
    updateWorkerSchema
} = require("../validations/workerValidation");
const AppError = require("../utils/AppError");
const Attendance = require("../modals/attendanceModel");
const JobCard = require("../modals/jobcartModel");
const getdate = require("../utils/getCurrentDate");
const jobcartRepository = require("../repository/jobcartRepository");
const { convertAddressToCordinate } = require("../utils/convertAdresstoCordinate");
const { normalizePhoneLast10 } = require("../utils/phoneHelper");

// Auto-generate coordinates from worker address
const autoGeocodeAddress = async (parts) => {
    try {
        const cleanParts = parts.filter(p => p && typeof p === "string" && p.trim() !== "");
        if (cleanParts.length === 0) return null;
        const completeAddress = cleanParts.join(", ");
        const coords = await convertAddressToCordinate(completeAddress);
        if (coords && coords.latitude && coords.longitude) {
            return {
                latitude: String(coords.latitude),
                longitude: String(coords.longitude)
            };
        }
    } catch (err) {
        console.error("[Worker Geocoding Error]:", err.message);
    }
    return null;
};



//  CREATE WORKER
const createWorker = async (data) => {

    const { error, value } = createWorkerSchema.validate(data);

    if (error) {
        throw new AppError(error.details[0].message, 400);
    }

    if (value.email === "") {
        value.email = null;
    }

    const { email, phone } = value;

    const [existingEmail, existingPhone] = await Promise.all([
        email ? workerRepository.findWorkerByEmail(email) : Promise.resolve(null),
        workerRepository.findWorkerByPhone(phone)
    ]);

    if (existingEmail) {
        throw new AppError("Worker already exists with this email", 409);
    }

    if (existingPhone) {
        throw new AppError("Worker already exists with this phone", 409);
    }

    // Auto-generate latitude and longitude from address
    if (value.address || value.city || value.pincode || value.state) {
        const coords = await autoGeocodeAddress([
            value.address,
            value.landmark,
            value.city,
            value.state,
            value.pincode
        ]);
        if (coords) {
            value.latitude = coords.latitude;
            value.longitude = coords.longitude;
        }
    }

    // If worker is not approved, ensure workerId is not generated or assigned
    if (value.fullWorkerApproved !== true) {
        delete value.workerId;
        value.workerId = null;
    }

    const worker = await workerRepository.createWorker(value);
    return worker;
};


// 🔥 UPDATE WORKER
const updateWorker = async (id, data) => {

    if (!id) {
        throw new AppError("Worker ID is required", 400);
    }

    const { error, value } = updateWorkerSchema.validate(data);

    if (error) {
        throw new AppError(error.details[0].message, 400);
    }

    if (value.email === "") {
        value.email = null;
    }

    // Auto-generate latitude and longitude if address fields are updated
    if (value.address !== undefined || value.city !== undefined || value.pincode !== undefined || value.state !== undefined || value.landmark !== undefined) {
        try {
            const existingWorker = await workerRepository.findWorkerById(id);
            const activeAddress = value.address !== undefined ? value.address : existingWorker?.address;
            const activeLandmark = value.landmark !== undefined ? value.landmark : existingWorker?.landmark;
            const activeCity = value.city !== undefined ? value.city : existingWorker?.city;
            const activeState = value.state !== undefined ? value.state : existingWorker?.state;
            const activePincode = value.pincode !== undefined ? value.pincode : existingWorker?.pincode;

            const coords = await autoGeocodeAddress([
                activeAddress,
                activeLandmark,
                activeCity,
                activeState,
                activePincode
            ]);
            if (coords) {
                value.latitude = coords.latitude;
                value.longitude = coords.longitude;
            }
        } catch (geoErr) {
            console.error("Geocoding failed during updateWorker:", geoErr.message);
        }
    }

    if (value.fullWorkerApproved === true || value.fullWorkerApproved === "true") {
        const Worker = require("../modals/workerModel");
        const existingWorker = await workerRepository.findWorkerById(id);
        if (existingWorker && !existingWorker.workerId) {
            value.workerId = await Worker.generateWorkerId();
        }
        if (value.isActive === undefined && existingWorker && !existingWorker.isActive) {
            value.isActive = true;
        }
    }

    const worker = await workerRepository.updateWorker(id, value);

    if (!worker) {
        throw new AppError("Worker not found", 404);
    }

    return worker;
};


// 🔥 DELETE WORKER
const deleteWorker = async (id) => {

    if (!id) {
        throw new AppError("Worker ID is required", 400);
    }

    const worker = await workerRepository.deleteWorker(id);

    if (!worker) {
        throw new AppError("Worker not found", 404);
    }

    return worker;
};


// 🔥 GET ALL WORKERS
const getAllWorkers = async (query) => {
    const result = await workerRepository.getAllWorkers(query);
    const workers = Array.isArray(result) ? result : result.workers;
    try {
        const todayStr = getdate();
        // Fetch all present attendance records for today
        const attendances = await Attendance.find({ date: todayStr, status: "present" }).populate("jobCardId");

        // Map workerId -> today's earnings
        const todayEarningsMap = {};
        for (const att of attendances) {
            if (!att.workerId) continue;
            const workerIdStr = att.workerId.toString();
            let earned = 0;
            if (att.jobCardId && att.jobCardId.status === "completed") {
                earned = 0;
            } else if (att.todaySalary !== undefined && att.todaySalary !== null) {
                earned = att.todaySalary;
            } else if (att.jobCardId) {
                if (att.jobCardId.monthlyNurseCost) {
                    const parts = (att.date || "").split("/");
                    if (parts.length >= 3) {
                        const [day, month, year] = parts;
                        const totaldays = new Date(parseInt(year, 10), parseInt(month, 10), 0).getDate();
                        earned = Math.floor(att.jobCardId.monthlyNurseCost / totaldays);
                    } else {
                        earned = att.jobCardId.perDayNurseCost || 0;
                    }
                } else {
                    earned = att.jobCardId.perDayNurseCost || 0;
                }
            }
            todayEarningsMap[workerIdStr] = (todayEarningsMap[workerIdStr] || 0) + earned;
        }

        // Add todayEarnings to each worker object
        const workersList = workers.map(w => {
            const obj = w.toObject ? w.toObject() : w;
            obj.todayEarnings = todayEarningsMap[obj._id.toString()] || 0;
            return obj;
        });

        if (Array.isArray(result)) {
            return workersList;
        } else {
            return {
                ...result,
                workers: workersList
            };
        }
    } catch (err) {
        console.error("Error calculating today's earnings in getAllWorkers service:", err);
        return result;
    }
};


// 🔥 GET WORKER BY ID
const getWorkerById = async (id) => {

    if (!id) {
        throw new AppError("Worker ID is required", 400);
    }

    const worker = await workerRepository.getWorkerById(id);

    if (!worker) {
        throw new AppError("Worker not found", 404);
    }

    return worker;
};


const findWorkerByEmail = async (email) => {
    return await workerRepository.findWorkerByEmail(email);
};

const findWorkerByPhone = async (phone) => {
    return await workerRepository.findWorkerByPhone(phone);
};

const findFreeWorkersService = async () => {
    return await workerRepository.findFreeWorkers();
};

const getWorkersByAdminId = async (adminId) => {
    if (!adminId) {
        throw new AppError("Admin ID is required", 400);
    }

    return await workerRepository.findWorkersByAdminId(adminId);
};

const getWorkersByBusyStatus = async (status) => {
    if (!status) {
        throw new AppError('Status is required. Use "busy" or "free"', 400);
    }

    const normalizedStatus = String(status).toLowerCase();
    if (normalizedStatus !== "busy" && normalizedStatus !== "free") {
        throw new AppError('Status must be "busy" or "free"', 400);
    }

    return await workerRepository.findWorkersByBusyStatus(normalizedStatus);
};

const getWorkersByDateRange = async (startDate, endDate) => {
    if (!startDate || !endDate) {
        throw new AppError("Start date and end date are required", 400);
    }

    const rangeStart = new Date(startDate);
    const rangeEnd = new Date(endDate);

    if (Number.isNaN(rangeStart.getTime()) || Number.isNaN(rangeEnd.getTime())) {
        throw new AppError("Invalid date format", 400);
    }

    if (rangeStart > rangeEnd) {
        throw new AppError("Start date cannot be after end date", 400);
    }

    return await workerRepository.findWorkersByDateRange(startDate, endDate);
};

const respondToCheckInAlert = async (workerId, jobCardId, status) => {

    const socketUtils = require("../utils/socket");

    const worker = await workerRepository.getWorkerById(workerId);
    if (!worker) throw new AppError("Worker not found", 404);

    const jobCard = await jobcartRepository.getJobCardById(jobCardId);
    if (!jobCard) throw new AppError("Job Card not found", 404);

    const slotIndex = worker.workerBookingSlot.findIndex(
        slot => slot.jobCardId.toString() === jobCardId.toString()
    );

    if (slotIndex === -1) {
        throw new AppError("Booking slot for this job not found on worker", 404);
    }

    if (status === "ontheway") {
        worker.workerBookingSlot[slotIndex].status = "ontheway";
        await workerRepository.updateWorker(workerId, worker);

        // 👑 Socket Notification to Admin
        const io = socketUtils.getIo();
        io.to("admin_room").emit("worker_ontheway", {
            message: `Worker ${worker.name} is on the way for Job Card #${jobCardId}`,
            jobCardId: jobCardId,
            workerId: workerId,
            workerName: worker.name
        });

        return { message: "Status updated to ontheway", worker };
    } else if (status === "rejected") {
        // Remove workerBookingSlot for this job card
        await workerRepository.removeWorkerBusySlot(workerId, jobCardId);
        const WokerInterstedList = jobCard?.workers?.interested || [];
        const checkIfworkerInWokerInterestedList = WokerInterstedList.some(
            item => (item._id ? item._id.toString() : item.toString()) === workerId.toString()
        );
        if (!checkIfworkerInWokerInterestedList) {
            await jobcartRepository.addWorkerToJobCard(jobCardId, workerId);
        }
        // Unassign worker from JobCard and return to pending status
        const updatedJobCard = await jobcartRepository.updateJobCard(jobCardId, {
            "workers.assigned": null,
            status: "pending",
            isAssigned: false,

        });

        const workerAvaileblebalance = Number(worker.availableBalance || 0) - 500;
        await workerRepository.updateWorker(workerId, { availableBalance: workerAvaileblebalance });
        //  Socket Notification to Admin
        const io = socketUtils.getIo();
        io.to("admin_room").emit("worker_rejected_job", {
            message: `Worker ${worker.name} has rejected the shift for Job Card #${jobCardId}`,
            jobCardId: jobCardId,
            workerId: workerId,
            workerName: worker.name
        });

        return { message: "Worker unassigned and slot removed", updatedJobCard };
    } else {
        throw new AppError("Invalid status, must be ontheway or rejected", 400);
    }
};

// 🔥 COMPLETE WORKER SELF REGISTRATION
const completeWorkerSelfRegistration = async (id, data) => {
    if (!id) {
        throw new AppError("Worker ID is required", 400);
    }

    const { completeWorkerSelfRegistrationSchema } = require("../validations/workerValidation");
    const { error, value } = completeWorkerSelfRegistrationSchema.validate(data);

    if (error) {
        throw new AppError(error.details[0].message, 400);
    }

    // Strip out any attempts to self-approve, self-verify, or self-assign workerId
    delete value.fullWorkerApproved;
    delete value.vcallVerification;
    delete value.workerId;

    // Auto-generate latitude and longitude from address on worker self-registration
    if (value.address || value.city || value.pincode || value.state) {
        const coords = await autoGeocodeAddress([
            value.address,
            value.landmark,
            value.city,
            value.state,
            value.pincode
        ]);
        if (coords) {
            value.latitude = coords.latitude;
            value.longitude = coords.longitude;
        }
    }

    // Automatically link Physiotherapy skill for Physiotherapists
    if (value.highestQualification && value.highestQualification.length > 0) {
        try {
            const Skill = require("../modals/skillModel");
            const physioSkill = await Skill.findOne({
                name: { $regex: /physio/i },
                category: "OTHERS"
            });
            if (physioSkill) {
                value.skills = [physioSkill._id.toString()];
            }
        } catch (err) {
            console.error("Error auto-linking Physiotherapy skill:", err);
        }
    }

    const worker = await workerRepository.updateWorker(id, value);
    if (!worker) {
        throw new AppError("Worker not found", 404);
    }
    return worker;
};

// 🔥 SUBMIT WORKER TEST
const submitWorkerTest = async (id, data) => {
    if (!id) {
        throw new AppError("Worker ID is required", 400);
    }

    const { testMark, testResult } = data;
    if (testMark === undefined || !testResult) {
        throw new AppError("testMark and testResult are required", 400);
    }

    const worker = await workerRepository.updateWorker(id, {
        test: true,
        testMark: Number(testMark),
        testResult
    });

    if (!worker) {
        throw new AppError("Worker not found", 404);
    }
    return worker;
};

// 🔥 UPDATE BANK DETAILS
const updateBankDetails = async (id, data) => {
    if (!id) {
        throw new AppError("Worker ID is required", 400);
    }

    const fields = [
        "bankName",
        "accountNumber",
        "ifscCode",
        "accountHolderName",
        "upiId"
    ];

    const updateData = {};
    fields.forEach(field => {
        if (data[field] !== undefined) {
            updateData[field] = data[field];
        }
    });

    if (data.scanner !== undefined) {
        updateData.scanner = data.scanner;
    }

    updateData.bankDetails = true;

    const worker = await workerRepository.updateWorker(id, updateData);
    if (!worker) {
        throw new AppError("Worker not found", 404);
    }
    return worker;
};

// 🔥 UPLOAD DOCUMENTS
const uploadDocuments = async (id, documents) => {
    if (!id) {
        throw new AppError("Worker ID is required", 400);
    }

    if (!documents || documents.length === 0) {
        throw new AppError("No documents provided", 400);
    }

    const worker = await workerRepository.getWorkerById(id);
    if (!worker) {
        throw new AppError("Worker not found", 404);
    }

    // Append new documents to existing documents
    const currentDocs = worker.documents || [];
    const updatedDocs = [...currentDocs, ...documents];

    const updatedWorker = await workerRepository.updateWorker(id, {
        documents: updatedDocs,
        documentsUpload: true
    });

    return updatedWorker;
};

// 🔥 GET WORKERS PENDING APPROVAL
const getWorkersPendingApproval = async () => {
    return await workerRepository.findWorkerPendingHasToApprove();
};

const createPartialProfileFromLead = async (data = {}) => {
    try {
        const normalizedPhone = normalizePhoneLast10(data?.phone);
        if (!normalizedPhone || normalizedPhone.length !== 10) {
            throw new Error(`Valid 10-digit phone number is required (${data?.phone || ""})`);
        }

        const sourceOfRecruitment = data?.sourceOfRecruitment || data?.sourseofRecrutment;
        if (sourceOfRecruitment !== "BYWORKERLEAD") {
            throw new Error(`Invalid sourceOfRecruitment: ${sourceOfRecruitment}`);
        }

        const existingWorker = await workerRepository.findWorkerByPhone(normalizedPhone);
        if (existingWorker) {
            const linkPatch = {};
            if (!existingWorker.workerleadId && data.workerleadId) {
                linkPatch.workerleadId = data.workerleadId;
            }
            if (!existingWorker.ashindstaff && data.ashindstaff) {
                linkPatch.ashindstaff = data.ashindstaff;
            }

            const linkedWorker = Object.keys(linkPatch).length > 0
                ? await workerRepository.updateWorker(existingWorker._id, linkPatch)
                : existingWorker;

            return {
                success: true,
                alreadyExists: true,
                worker: linkedWorker || existingWorker
            };
        }

        const { sourseofRecrutment: _legacySource, ...rest } = data;
        const workerPayload = {
            ...rest,
            phone: normalizedPhone,
            sourceOfRecruitment: "BYWORKERLEAD",
            fullWorkerApproved: false,
            workerId: null
        };

        const createdWorker = await workerRepository.createWorker(workerPayload);
        return {
            success: true,
            alreadyExists: false,
            worker: createdWorker
        };
    } catch (error) {
        throw new Error(error.message || "Error while creating initial worker profile");
    }
};

module.exports = {
    createWorker,
    updateWorker,
    deleteWorker,
    getAllWorkers,
    getWorkerById,
    findWorkerByEmail,
    findWorkerByPhone,
    findFreeWorkersService,
    getWorkersByAdminId,
    getWorkersByBusyStatus,
    getWorkersByDateRange,
    respondToCheckInAlert,
    completeWorkerSelfRegistration,
    submitWorkerTest,
    updateBankDetails,
    uploadDocuments,
    getWorkersPendingApproval,
    createPartialProfileFromLead
};