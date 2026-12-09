const workerService = require("../services/workerService");
const workerMatchingService = require("../services/workerMatchingService");
const cleanArray = (arr) => {
    if (typeof arr === "string") {
        if (arr.trim() === "") return [];
        try {
            const parsed = JSON.parse(arr);
            if (Array.isArray(parsed)) {
                return parsed.filter(x => x !== null && x !== undefined && String(x).trim() !== "");
            }
            return [parsed].filter(x => x !== null && x !== undefined && String(x).trim() !== "");
        } catch (e) {
            return [arr].filter(x => x !== null && x !== undefined && String(x).trim() !== "");
        }
    }
    if (Array.isArray(arr)) {
        return arr.filter(x => x !== null && x !== undefined && String(x).trim() !== "");
    }
    return arr;
};

//  CREATE WORKER CONTROLLER
const createWorkerController = async (req, res) => {
    try {
        const workerData = { ...req.body };

        const adminId = req?.user?.id;
        console.log(req?.user, "req?.user from worker controller create");
        if (adminId) {
            workerData.adminId = adminId;
            workerData.fullWorkerApproved = true; // Auto-approved if created by admin
        } else {
            workerData.fullWorkerApproved = false; // Requires admin approval if self-created
        }
        // Handle uploaded files (Photo & Documents)
        if (req.files) {
            // Check if frontend uses "image" or "photo" as field name
            if (req.files.image && req.files.image.length > 0) {
                workerData.photo = req.files.image[0].location || req.files.image[0].path;
            } else if (req.files.photo && req.files.photo.length > 0) {
                workerData.photo = req.files.photo[0].location || req.files.photo[0].path;
            }

            if (req.files.documents && req.files.documents.length > 0) {
                let documentNames = [];
                if (req.body.documentNames) {
                    if (Array.isArray(req.body.documentNames)) {
                        documentNames = req.body.documentNames;
                    } else if (typeof req.body.documentNames === "string") {
                        try {
                            const parsed = JSON.parse(req.body.documentNames);
                            documentNames = Array.isArray(parsed) ? parsed : [parsed];
                        } catch (e) {
                            documentNames = [req.body.documentNames];
                        }
                    }
                }
                workerData.documents = req.files.documents.map((file, index) => ({
                    url: file.location || file.path,
                    name: documentNames[index] || `Document ${index + 1}`
                }));
            }

            if (req.files.scanner && req.files.scanner.length > 0) {
                workerData.scanner = req.files.scanner[0].location || req.files.scanner[0].path;
            }
        }

        // Clean and parse array inputs from FormData strings
        workerData.services = cleanArray(workerData.services);
        workerData.skills = cleanArray(workerData.skills);
        const cityPref = workerData.prefer_city || workerData.perferdworkingcity || workerData.preferedworkingcity || workerData.preferredworkingcity || workerData.preferredWorkingCity || workerData.preferredCity || workerData.preferredcity || workerData.workingCity || workerData.workingcity;
        if (cityPref !== undefined) workerData.prefer_city = cleanArray(cityPref);
        if (workerData.handledCases !== undefined) workerData.handledCases = cleanArray(workerData.handledCases);
        if (workerData.preferredWorkArea !== undefined) workerData.preferredWorkArea = cleanArray(workerData.preferredWorkArea);
        if (workerData.timeSlots !== undefined) workerData.timeSlots = cleanArray(workerData.timeSlots);

        if (workerData.phone) {
            const worker = await workerService.findWorkerByPhone(workerData.phone);
            if (worker) {
                return res.status(400).json({
                    success: false,
                    message: "Worker with this phone number already exists"
                });
            }
        }

        const worker = await workerService.createWorker(workerData);


        return res.status(201).json({
            success: true,
            message: "Worker created successfully",
            data: worker
        });

    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

// 🔥 UPDATE WORKER CONTROLLER
const updateWorkerController = async (req, res) => {
    try {
        const { id } = req.params;
        const workerData = { ...req.body };
        const adminId = req?.admin?.id || req?.user?.id || req?.worker?.id;
        if (!adminId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized"
            });
        }
        workerData.adminId = adminId;
        // Handle uploaded files during update
        if (req.files) {
            if (req.files.image && req.files.image.length > 0) {
                workerData.photo = req.files.image[0].location || req.files.image[0].path;
            } else if (req.files.photo && req.files.photo.length > 0) {
                workerData.photo = req.files.photo[0].location || req.files.photo[0].path;
            }

            if (req.files.documents && req.files.documents.length > 0) {
                // Note: updating documents might just overwrite the array depending on requirement
                let documentNames = [];
                if (req.body.documentNames) {
                    if (Array.isArray(req.body.documentNames)) {
                        documentNames = req.body.documentNames;
                    } else if (typeof req.body.documentNames === "string") {
                        try {
                            const parsed = JSON.parse(req.body.documentNames);
                            documentNames = Array.isArray(parsed) ? parsed : [parsed];
                        } catch (e) {
                            documentNames = [req.body.documentNames];
                        }
                    }
                }
                workerData.documents = req.files.documents.map((file, index) => ({
                    url: file.location || file.path,
                    name: documentNames[index] || `Document ${index + 1}`
                }));
            }

            if (req.files.scanner && req.files.scanner.length > 0) {
                workerData.scanner = req.files.scanner[0].location || req.files.scanner[0].path;
            }
        }

        // Clean and parse array inputs from FormData strings
        if (workerData.services !== undefined) workerData.services = cleanArray(workerData.services);
        if (workerData.skills !== undefined) workerData.skills = cleanArray(workerData.skills);
        const updateCityPref = workerData.prefer_city !== undefined ? workerData.prefer_city : (workerData.perferdworkingcity || workerData.preferedworkingcity || workerData.preferredworkingcity || workerData.preferredWorkingCity || workerData.preferredCity || workerData.preferredcity || workerData.workingCity || workerData.workingcity);
        if (updateCityPref !== undefined) workerData.prefer_city = cleanArray(updateCityPref);
        if (workerData.handledCases !== undefined) workerData.handledCases = cleanArray(workerData.handledCases);
        if (workerData.preferredWorkArea !== undefined) workerData.preferredWorkArea = cleanArray(workerData.preferredWorkArea);
        if (workerData.timeSlots !== undefined) workerData.timeSlots = cleanArray(workerData.timeSlots);

        const worker = await workerService.updateWorker(id, workerData);

        return res.status(200).json({
            success: true,
            message: "Worker updated successfully",
            data: worker
        });

    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};


// 🔥 GET ALL WORKERS CONTROLLER
const getAllWorkersController = async (req, res) => {
    try {
        const workers = await workerService.getAllWorkers(req.query);

        return res.status(200).json({
            success: true,
            data: workers
        });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};


// 🔥 GET SINGLE WORKER BY ID CONTROLLER
const getWorkerByIdController = async (req, res) => {
    try {
        const { id } = req.params;
        const worker = await workerService.getWorkerById(id);

        return res.status(200).json({
            success: true,
            data: worker
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};


// 🔥 DELETE WORKER CONTROLLER
const deleteWorkerController = async (req, res) => {
    try {
        const { id } = req.params;
        await workerService.deleteWorker(id);

        return res.status(200).json({
            success: true,
            message: "Worker deleted successfully"
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};


const getWorkerByPhoneController = async (req, res) => {
    try {
        const { phone } = req.params;
        const worker = await workerService.findWorkerByPhone(phone);

        return res.status(200).json({
            success: true,
            data: worker
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const getWorkerByEmailController = async (req, res) => {
    try {
        const { email } = req.params;
        const worker = await workerService.findWorkerByEmail(email);

        return res.status(200).json({
            success: true,
            data: worker
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const getFreeWorkersController = async (req, res) => {
    try {
        const workers = await workerService.findFreeWorkersService();

        return res.status(200).json({
            success: true,
            data: workers
        });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const getWorkersByAdminIdController = async (req, res) => {
    try {
        const { adminId } = req.params;
        const workers = await workerService.getWorkersByAdminId(adminId);

        return res.status(200).json({
            success: true,
            count: workers.length,
            data: workers,
        });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            message: error.message,
        });
    }
};

const getWorkersByBusyStatusController = async (req, res) => {
    try {
        const { status } = req.params;
        const workers = await workerService.getWorkersByBusyStatus(status);

        return res.status(200).json({
            success: true,
            count: workers.length,
            data: workers,
        });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            message: error.message,
        });
    }
};

const getWorkersByDateRangeController = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;
        const workers = await workerService.getWorkersByDateRange(startDate, endDate);

        return res.status(200).json({
            success: true,
            count: workers.length,
            data: workers,
        });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            message: error.message,
        });
    }
};

const respondToCheckInAlertController = async (req, res) => {
    try {
        const { workerId, jobCardId, status } = req.body;

        if (!workerId || !jobCardId || !status) {
            return res.status(400).json({
                success: false,
                message: "workerId, jobCardId, and status are required"
            });
        }

        const result = await workerService.respondToCheckInAlert(workerId, jobCardId, status);

        return res.status(200).json({
            success: true,
            ...result
        });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const completeWorkerSelfRegistrationController = async (req, res) => {
    try {
        const workerId = req?.worker?.id;
        if (!workerId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized"
            });
        }

        const data = { ...req.body };

        // Clean and parse array inputs from FormData strings
        data.services = cleanArray(data.services);
        data.skills = cleanArray(data.skills);
        const selfRegCityPref = data.prefer_city || data.perferdworkingcity || data.preferedworkingcity || data.preferredworkingcity || data.preferredWorkingCity || data.preferredCity || data.preferredcity || data.workingCity || data.workingcity;
        if (selfRegCityPref !== undefined) data.prefer_city = cleanArray(selfRegCityPref);

        const worker = await workerService.completeWorkerSelfRegistration(workerId, data);

        return res.status(200).json({
            success: true,
            message: "Registration profile completed successfully",
            data: worker
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const submitWorkerTestController = async (req, res) => {
    try {
        const workerId = req?.worker?.id;
        if (!workerId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized"
            });
        }

        const worker = await workerService.submitWorkerTest(workerId, req.body);

        return res.status(200).json({
            success: true,
            message: "Test submitted successfully",
            data: worker
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const updateBankDetailsController = async (req, res) => {
    try {
        const workerId = req?.worker?.id;
        if (!workerId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized"
            });
        }

        const data = { ...req.body };
        if (req.files && req.files.scanner && req.files.scanner.length > 0) {
            data.scanner = req.files.scanner[0].location || req.files.scanner[0].path;
        }

        const worker = await workerService.updateBankDetails(workerId, data);

        return res.status(200).json({
            success: true,
            message: "Bank details updated successfully",
            data: worker
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const uploadDocumentsController = async (req, res) => {
    try {
        const workerId = req?.worker?.id;
        if (!workerId) {
            return res.status(401).json({
                success: false,
                message: "Unauthorized"
            });
        }

        if (!req.files || !req.files.documents || req.files.documents.length === 0) {
            return res.status(400).json({
                success: false,
                message: "No documents uploaded"
            });
        }

        let documentNames = [];
        if (req.body.documentNames) {
            if (Array.isArray(req.body.documentNames)) {
                documentNames = req.body.documentNames;
            } else if (typeof req.body.documentNames === "string") {
                try {
                    const parsed = JSON.parse(req.body.documentNames);
                    documentNames = Array.isArray(parsed) ? parsed : [parsed];
                } catch (e) {
                    documentNames = [req.body.documentNames];
                }
            }
        }

        const documents = req.files.documents.map((file, index) => ({
            url: file.location || file.path,
            name: documentNames[index] || `Document ${index + 1}`
        }));

        const worker = await workerService.uploadDocuments(workerId, documents);

        return res.status(200).json({
            success: true,
            message: "Documents uploaded successfully",
            data: worker
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const adminApproveWorkerController = async (req, res) => {
    try {
        const { id } = req.params;
        const data = { ...req.body };

        if (!id) {
            return res.status(400).json({ success: false, message: "Worker ID is required" });
        }

        // Only allow explicit status fields — no full profile changes via this endpoint
        const allowedFields = [
            "test",
            "testMark",
            "testResult",
            "vcallVerification",
            "documentsUpload",
            "bankDetails",
            "fullWorkerApproved",
            "isActive"
        ];

        const updateFields = {};
        allowedFields.forEach(field => {
            if (data[field] !== undefined) {
                updateFields[field] = data[field];
            }
        });

        if (Object.keys(updateFields).length === 0) {
            return res.status(400).json({
                success: false,
                message: "No valid status fields provided. Allowed fields: " + allowedFields.join(", ")
            });
        }

        // Use repository directly to bypass Joi schema validation (status-only update)
        const mongoose = require("mongoose");
        let targetId = id;
        const Worker = require("../modals/workerModel");
        if (!mongoose.Types.ObjectId.isValid(id)) {
            const w = await Worker.findOne({ workerId: id });
            if (!w) {
                return res.status(404).json({ success: false, message: "Worker not found" });
            }
            targetId = w._id;
        }

        const existingWorker = await Worker.findById(targetId);
        if (!existingWorker) {
            return res.status(404).json({ success: false, message: "Worker not found" });
        }

        const isApproving = updateFields.fullWorkerApproved === true || updateFields.fullWorkerApproved === "true";
        if (isApproving) {
            // Generate workerId on final approval if worker does not have one yet
            if (!existingWorker.workerId) {
                updateFields.workerId = await Worker.generateWorkerId();
            }
            // Ensure worker is on active list upon approval unless explicitly set to false
            if (updateFields.isActive === undefined) {
                updateFields.isActive = true;
            }
        }

        const workerRepository = require("../repository/workerRepository");
        const worker = await workerRepository.updateWorker(targetId, updateFields);

        if (!worker) {
            return res.status(404).json({ success: false, message: "Worker not found" });
        }

        try {
            const socketUtils = require("../utils/socket");
            socketUtils.getIo().to(targetId.toString()).emit("worker_status_updated", {
                workerId: targetId.toString(),
                fullWorkerApproved: worker.fullWorkerApproved,
                isActive: worker.isActive
            });
        } catch (_) {}

        return res.status(200).json({
            success: true,
            message: "Worker approval status updated successfully",
            data: worker
        });
    } catch (error) {
        const statusCode = error.statusCode || 400;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

const getWorkersPendingApprovalController = async (req, res) => {
    try {
        const workers = await workerService.getWorkersPendingApproval();
        const Worker = require("../modals/workerModel");
        
        const [totalActive, totalPending] = await Promise.all([
            Worker.countDocuments({ fullWorkerApproved: true }),
            Worker.countDocuments({
                fullWorkerApproved: { $ne: true },
                isPhoneVerified: true,
                $or: [
                    { test: { $ne: true } },
                    { bankDetails: { $ne: true } },
                    { vcallVerification: { $ne: true } },
                    { documentsUpload: { $ne: true } }
                ]
            })
        ]);

        return res.status(200).json({
            success: true,
            data: {
                workers,
                totalActive,
                totalPending,
                totalNeedApprove: workers.length
            }
        });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * 1. Matching in JobCard
 */
const matchWorkersForJobCardController = async (req, res) => {
    try {
        const jobCardId = req.params.jobCardId || req.params.id || req.query.jobCardId || req.query.id || req.body?.jobCardId;
        const queryOptions = {
            ...req.query,
            ...(req.body || {})
        };

        const result = await workerMatchingService.matchWorkersForJobCard(jobCardId, queryOptions);

        return res.status(200).json({
            success: true,
            message: "Workers matched and filtered successfully",
            totalMatched: result.totalMatched !== undefined ? result.totalMatched : (result.workers ? result.workers.length : 0),
            bookingInfo: result.bookingInfo,
            filtersApplied: result.filtersApplied,
            pagination: result.pagination,
            data: result.workers || result
        });
    } catch (error) {
        console.error("Error in matchWorkersForJobCardController:", error);
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to match workers for JobCard"
        });
    }
};

/**
 * 2. Matching in Quick Enquiry
 */
const matchWorkersForQuickEnquiryController = async (req, res) => {
    try {
        const enquiryId = req.params.enquiryId || req.params.id || req.query.enquiryId || req.query.id || req.body?.enquiryId;
        const queryOptions = {
            ...req.query,
            ...(req.body || {})
        };

        const result = await workerMatchingService.matchWorkersForQuickEnquiry(enquiryId, queryOptions);

        return res.status(200).json({
            success: true,
            message: "Workers matched successfully for Quick Enquiry",
            data: result
        });
    } catch (error) {
        console.error("Error in matchWorkersForQuickEnquiryController:", error);
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to match workers for Quick Enquiry"
        });
    }
};

/**
 * 3. Matching in Service Enquiry
 */
const matchWorkersForServiceEnquiryController = async (req, res) => {
    try {
        const enquiryId = req.params.enquiryId || req.params.id || req.query.enquiryId || req.query.id || req.body?.enquiryId;
        const queryOptions = {
            ...req.query,
            ...(req.body || {})
        };

        const result = await workerMatchingService.matchWorkersForServiceEnquiry(enquiryId, queryOptions);

        return res.status(200).json({
            success: true,
            message: "Workers matched successfully for Service Enquiry",
            data: result
        });
    } catch (error) {
        console.error("Error in matchWorkersForServiceEnquiryController:", error);
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to match workers for Service Enquiry"
        });
    }
};

// 1. Dedicated JobCard Worker Matcher
const matchJobCardWorkersController = async (req, res) => {
    try {
        const { jobCardId } = req.params;
        const queryOptions = {
            jobCardId,
            matchService: req.query.matchService !== undefined ? req.query.matchService : true,
            filterBusy: req.query.filterBusy !== undefined ? req.query.filterBusy : true,
            matchGender: req.query.matchGender !== undefined ? req.query.matchGender : true,
            matchRadius: req.query.matchRadius !== undefined ? req.query.matchRadius : true,
            radius: req.query.radius !== undefined ? req.query.radius : 15,
            matchSkills: req.query.matchSkills !== undefined ? req.query.matchSkills : true,
            matchCapacity: req.query.matchCapacity !== undefined ? req.query.matchCapacity : false,
            ...req.query
        };

        const result = await workerMatchingService.findMatchedWorkersForBooking(queryOptions);

        return res.status(200).json({
            success: true,
            message: "JobCard candidate workers matched successfully",
            totalMatched: result.totalMatched !== undefined ? result.totalMatched : (result.workers ? result.workers.length : 0),
            bookingInfo: result.bookingInfo,
            filtersApplied: result.filtersApplied,
            pagination: result.pagination,
            data: result.workers || result
        });
    } catch (error) {
        console.error("Error in matchJobCardWorkersController:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to match workers for JobCard"
        });
    }
};

// 2. Dedicated Quick Enquiry Worker Matcher
const matchQuickEnquiryWorkersController = async (req, res) => {
    try {
        const { quickEnquiryId } = req.params;
        const queryOptions = {
            enquiryId: quickEnquiryId,
            matchService: req.query.matchService !== undefined ? req.query.matchService : false,
            filterBusy: req.query.filterBusy !== undefined ? req.query.filterBusy : true,
            matchGender: req.query.matchGender !== undefined ? req.query.matchGender : true,
            matchRadius: req.query.matchRadius !== undefined ? req.query.matchRadius : true,
            radius: req.query.radius !== undefined ? req.query.radius : 15,
            matchSkills: req.query.matchSkills !== undefined ? req.query.matchSkills : false,
            matchCapacity: req.query.matchCapacity !== undefined ? req.query.matchCapacity : false,
            ...req.query
        };

        const result = await workerMatchingService.findMatchedWorkersForBooking(queryOptions);

        return res.status(200).json({
            success: true,
            message: "Quick Enquiry candidate workers matched successfully",
            totalMatched: result.totalMatched !== undefined ? result.totalMatched : (result.workers ? result.workers.length : 0),
            bookingInfo: result.bookingInfo,
            filtersApplied: result.filtersApplied,
            pagination: result.pagination,
            data: result.workers || result
        });
    } catch (error) {
        console.error("Error in matchQuickEnquiryWorkersController:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to match workers for Quick Enquiry"
        });
    }
};

// 3. Dedicated Service Enquiry Worker Matcher
const matchServiceEnquiryWorkersController = async (req, res) => {
    try {
        const { serviceEnquiryId } = req.params;
        const queryOptions = {
            enquiryId: serviceEnquiryId,
            matchService: req.query.matchService !== undefined ? req.query.matchService : true,
            filterBusy: req.query.filterBusy !== undefined ? req.query.filterBusy : true,
            matchGender: req.query.matchGender !== undefined ? req.query.matchGender : true,
            matchRadius: req.query.matchRadius !== undefined ? req.query.matchRadius : true,
            radius: req.query.radius !== undefined ? req.query.radius : 15,
            matchSkills: req.query.matchSkills !== undefined ? req.query.matchSkills : true,
            matchCapacity: req.query.matchCapacity !== undefined ? req.query.matchCapacity : false,
            ...req.query
        };

        const result = await workerMatchingService.findMatchedWorkersForBooking(queryOptions);

        return res.status(200).json({
            success: true,
            message: "Service Enquiry candidate workers matched successfully",
            totalMatched: result.totalMatched !== undefined ? result.totalMatched : (result.workers ? result.workers.length : 0),
            bookingInfo: result.bookingInfo,
            filtersApplied: result.filtersApplied,
            pagination: result.pagination,
            data: result.workers || result
        });
    } catch (error) {
        console.error("Error in matchServiceEnquiryWorkersController:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Failed to match workers for Service Enquiry"
        });
    }
};

/**
 * 4. Generic Matching for Bookings / Manual Matchmaker
 */
const matchWorkersForBookingController = async (req, res) => {
    try {
        const queryOptions = {
            ...req.query,
            ...(req.body || {})
        };

        const result = await workerMatchingService.findMatchedWorkersForBooking(queryOptions);

        return res.status(200).json({
            success: true,
            message: "Workers matched and filtered successfully",
            totalMatched: result.totalMatched !== undefined ? result.totalMatched : (result.workers ? result.workers.length : 0),
            bookingInfo: result.bookingInfo,
            filtersApplied: result.filtersApplied,
            pagination: result.pagination,
            data: result.workers || result
        });
    } catch (error) {
        console.error("Error in matchWorkersForBookingController:", error);
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            message: error.message || "Failed to match workers for booking"
        });
    }
};

module.exports = {
    createWorkerController,
    updateWorkerController,
    getAllWorkersController,
    getWorkerByIdController,
    deleteWorkerController,
    getWorkerByPhoneController,
    getWorkerByEmailController,
    getFreeWorkersController,
    getWorkersByAdminIdController,
    getWorkersByBusyStatusController,
    getWorkersByDateRangeController,
    respondToCheckInAlertController,
    completeWorkerSelfRegistrationController,
    submitWorkerTestController,
    updateBankDetailsController,
    uploadDocumentsController,
    adminApproveWorkerController,
    getWorkersPendingApprovalController,
    matchWorkersForBookingController,
    matchBookingWorkersController: matchWorkersForBookingController,
    matchJobCardWorkersController,
    matchQuickEnquiryWorkersController,
    matchServiceEnquiryWorkersController,
    matchWorkersForJobCardController,
    matchWorkersForQuickEnquiryController,
    matchWorkersForServiceEnquiryController
};