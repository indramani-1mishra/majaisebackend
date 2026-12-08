const mongoose = require("mongoose");
const RentalRepoClass = require("../repository/rentalRepo");
const RentalOrder = require("../modals/rentalOrder");
const RentalEquipmentService = require("../services/RentalEquipmentOrdar");
const PaymentTransaction = require("../modals/PaymentTransaction");
const { createRentalInvoiceService } = require("../services/invoiceService");
const upload = require("../middleware/multer");

const rentalRepo = new RentalRepoClass(RentalOrder);
const rentalService = new RentalEquipmentService(rentalRepo);

// Multer middleware for Rental Order images (Client KYC Document + Equipment Installation Photos + Patient/Family Photo)
const uploadRentalImages = upload.fields([
    { name: "documentImages", maxCount: 1 },
    { name: "installedPhotos", maxCount: 10 },
    { name: "patientOrFamilyPhoto", maxCount: 1 }
]);

/**
 * Create a new Rental Equipment Order
 * Handles Admin floor creation with Advance Cash, or Client self-service booking
 */
const createRentalOrderController = async (req, res) => {
    try {
        const payload = { ...req.body };

        // 1. Parse JSON fields from FormData if they were stringified
        if (payload.clientdetails && typeof payload.clientdetails === "string") {
            try {
                payload.clientdetails = JSON.parse(payload.clientdetails);
            } catch (err) {
                console.error("Failed to parse payload.clientdetails JSON:", err.message);
            }
        }
        if (payload.equipmentItems && typeof payload.equipmentItems === "string") {
            try {
                payload.equipmentItems = JSON.parse(payload.equipmentItems);
            } catch (err) {
                console.error("Failed to parse payload.equipmentItems JSON:", err.message);
            }
        }
        if (payload.items && typeof payload.items === "string") {
            try {
                payload.items = JSON.parse(payload.items);
            } catch (err) { }
        }
        // Normalize equipmentItems if frontend passed it as 'items'
        if ((!payload.equipmentItems || payload.equipmentItems.length === 0) && payload.items) {
            payload.equipmentItems = payload.items;
        }

        // Parse installedPhotos if passed as JSON string
        let photoNames = [];
        if (payload.installedPhotos) {
            if (typeof payload.installedPhotos === "string") {
                try {
                    const parsed = JSON.parse(payload.installedPhotos);
                    if (Array.isArray(parsed)) {
                        photoNames = parsed.map(p => p.name || "Installed Equipment");
                        payload.installedPhotos = parsed;
                    }
                } catch (e) {
                    photoNames = [];
                }
            } else if (Array.isArray(payload.installedPhotos)) {
                photoNames = payload.installedPhotos.map(p => p.name || "Installed Equipment");
            }
        }

        // Parse boolean and numeric fields from FormData
        if (payload.isAdvanceAmountPaid !== undefined) {
            payload.isAdvanceAmountPaid = String(payload.isAdvanceAmountPaid) === "true";
        }
        if (payload.advanceAmount !== undefined) {
            payload.advanceAmount = Number(payload.advanceAmount) || 0;
        }
        if (payload.securityDepositAmount !== undefined) {
            payload.securityDepositAmount = Number(payload.securityDepositAmount) || 0;
        }
        if (payload.durationCount !== undefined) {
            payload.durationCount = Number(payload.durationCount) || 1;
        }
        if (payload.isSameState !== undefined) {
            payload.isSameState = String(payload.isSameState) === "true";
        }

        // 2. Handle KYC Document Image from AWS S3 (req.files.documentImages)
        if (req.files && req.files.documentImages && req.files.documentImages.length > 0) {
            const docFile = req.files.documentImages[0];
            if (!payload.clientdetails) payload.clientdetails = {};
            payload.clientdetails.documentImages = docFile.location || docFile.path;
        }

        // 3. Handle Installed Equipment Photos from AWS S3 (req.files.installedPhotos)
        if (req.files && req.files.installedPhotos && req.files.installedPhotos.length > 0) {
            const uploadedS3Photos = req.files.installedPhotos.map((file, index) => ({
                name: photoNames[index] || `Installed Equipment ${index + 1}`,
                photo: file.location || file.path,
                uploadedAt: new Date()
            }));

            // Merge with any pre-existing URL-based photos in payload
            const existingUrlPhotos = Array.isArray(payload.installedPhotos)
                ? payload.installedPhotos.filter(p => p && typeof p.photo === "string" && p.photo.startsWith("http"))
                : [];

            payload.installedPhotos = [...existingUrlPhotos, ...uploadedS3Photos];
        }

        // 3b. Handle Photo with Patient or Family from AWS S3 (req.files.patientOrFamilyPhoto)
        if (req.files && req.files.patientOrFamilyPhoto && req.files.patientOrFamilyPhoto.length > 0) {
            const patientPhotoFile = req.files.patientOrFamilyPhoto[0];
            payload.patientOrFamilyPhoto = patientPhotoFile.location || patientPhotoFile.path;
        }

        // 4. Resolve creator identity & role
        const userRole = req.user?.role || req.admin?.role || payload.orderedByRole || "admin";
        payload.orderedByRole = userRole;

        if (userRole === "admin") {
            payload.adminId = req.user?._id || req.admin?._id || req.user?.id || payload.adminId;
        } else {
            payload.userid = req.user?._id || payload.userid;
        }

        const newOrder = await rentalService.createRenatlOrdar(payload);

        return res.status(201).json({
            success: true,
            message: "Rental order created successfully",
            data: newOrder
        });
    } catch (error) {
        console.error("Error in createRentalOrderController:", error.message);
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * Get all rental orders with filters & pagination (Admin)
 */
const getAllRentalOrdersController = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 20,
            orderStatus,
            paymentStatus,
            search
        } = req.query;

        const filter = {};
        if (orderStatus) filter.orderStatus = orderStatus;
        if (paymentStatus) filter.paymentStatus = paymentStatus;

        if (search) {
            filter.$or = [
                { rentalOrderNumber: { $regex: search, $options: "i" } },
                { "clientdetails.name": { $regex: search, $options: "i" } },
                { "clientdetails.phone": { $regex: search, $options: "i" } },
                { "deliveryAddress.city": { $regex: search, $options: "i" } }
            ];
        }

        const result = await rentalRepo.getAllRentalOrders(filter, {
            page: parseInt(page),
            limit: parseInt(limit),
            sort: { createdAt: -1 }
        });

        return res.status(200).json({
            success: true,
            data: result.orders,
            pagination: {
                totalCount: result.totalCount,
                page: result.page,
                totalPages: result.totalPages
            }
        });
    } catch (error) {
        console.error("Error in getAllRentalOrdersController:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * Get single rental order by MongoDB ID or Order Number
 */
const getRentalOrderByIdController = async (req, res) => {
    try {
        const { id } = req.params;

        let order = null;
        if (id.startsWith("SH-RNT-") || id.startsWith("RNT-")) {
            order = await rentalRepo.getRentalOrderByOrderNumber(id);
        } else if (mongoose.Types.ObjectId.isValid(id)) {
            order = await rentalRepo.getRentalOrderById(id);
        } else {
            return res.status(400).json({
                success: false,
                message: `Invalid rental order ID or order number format: "${id}".`
            });
        }

        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Rental order not found"
            });
        }

        return res.status(200).json({
            success: true,
            data: order
        });
    } catch (error) {
        console.error("Error in getRentalOrderByIdController:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * Get all rental orders for authenticated client ("My Rentals")
 */
const getMyRentalOrdersController = async (req, res) => {
    try {
        const userId = req.user?._id || req.query.userid;
        if (!userId) {
            return res.status(400).json({
                success: false,
                message: "User ID is required"
            });
        }

        const orders = await rentalRepo.getRentalOrdersByUserId(userId);

        return res.status(200).json({
            success: true,
            count: orders.length,
            data: orders
        });
    } catch (error) {
        console.error("Error in getMyRentalOrdersController:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * Record Balance Payment (When Client pays remaining balance in cash or online)
 */
const recordRentalPaymentController = async (req, res) => {
    try {
        const { id } = req.params;
        const { paymentMethod = "cash", gateway = "MANUAL", transactionRef } = req.body;
        const amount = req.body?.paymentAmount;
        console.log(id, amount, paymentMethod, gateway, transactionRef);

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: `Invalid rental order ID format: "${id}".`
            });
        }

        if (!amount || Number(amount) <= 0) {
            return res.status(400).json({
                success: false,
                message: "Valid payment amount is required"
            });
        }

        const order = await rentalRepo.getRentalOrderById(id);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: "Rental order not found"
            });
        }

        const currentRemaining = Number(order.remainingAmount || 0);
        if (currentRemaining <= 0) {
            return res.status(400).json({
                success: false,
                message: "This rental order is already fully paid. Outstanding balance is ₹0."
            });
        }

        const paymentAmount = Number(amount);
        if (paymentAmount > currentRemaining) {
            return res.status(400).json({
                success: false,
                message: `Payment amount (₹${paymentAmount}) cannot exceed the remaining balance of ₹${currentRemaining}.`
            });
        }

        const newRemaining = Math.max(0, currentRemaining - paymentAmount);

        // 1. Create PaymentTransaction in central ledger
        const transaction = await PaymentTransaction.create({
            orderId: transactionRef || `MANUAL-RNT-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
            userId: order.userid,
            referenceType: "RentalOrder",
            referenceId: order._id,
            amount: paymentAmount,
            currency: "INR",
            paymentMethod: paymentMethod,
            gateway: gateway,
            status: "success",
            customerName: order.clientdetails?.name || "Client",
            customerPhone: order.clientdetails?.phone || "",
            customerEmail: order.clientdetails?.email || ""
        });

        // 2. Link payment to the RentalOrder
        const updatedOrder = await rentalRepo.addPaymentToOrder(order._id, {
            paymentId: transaction._id,
            paidAmount: paymentAmount,
            remainingAmount: newRemaining,
            paymentMethod: paymentMethod,
            paymentDate: new Date()
        });

        // 3. Trigger Balance Clearance Invoice PDF & WhatsApp dispatch asynchronously
        createRentalInvoiceService({
            rentalOrder: order._id,
            paymentTransaction: transaction._id,
            rentalInvoiceType: newRemaining <= 0 ? "balance" : "advance",
            amountPaid: paymentAmount,
            remainingBalance: newRemaining
        }).catch(invErr => {
            console.error("[Rental Invoice] Balance invoice generation failed:", invErr.message);
        });

        return res.status(200).json({
            success: true,
            message: "Payment recorded successfully",
            data: {
                order: updatedOrder,
                transaction
            }
        });
    } catch (error) {
        console.error("Error in recordRentalPaymentController:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * Update Rental Order Status (Admin)
 */
const updateRentalOrderStatusController = async (req, res) => {
    try {
        const { id } = req.params;
        const { orderStatus, note } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: `Invalid rental order ID format: "${id}".`
            });
        }

        const updateData = {};
        if (orderStatus) updateData.orderStatus = orderStatus;
        if (note) updateData.note = note;

        const updatedOrder = await rentalRepo.updateRentalOrder(id, updateData);
        if (!updatedOrder) {
            return res.status(404).json({
                success: false,
                message: "Rental order not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: "Rental order updated successfully",
            data: updatedOrder
        });
    } catch (error) {
        console.error("Error in updateRentalOrderStatusController:", error.message);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * Renew a Rental Order (Admin manual / PG payment, or Client verified paymentId)
 */
const renewRentalOrderController = async (req, res) => {
    try {
        const payload = { ...req.body };
        const rentalOrderId = req.params.id || payload.rentalOrderId || payload.orderId || payload.OrderId;

        const callerRole = String(req.user?.role || req.admin?.role || "").toLowerCase();
        const isAdminCaller = ["admin", "subadmin", "hr", "staff"].includes(callerRole);

        const actorId = req.user?._id || req.user?.id || req.admin?._id || req.admin?.id;

        const renewalInput = {
            ...payload,
            rentalOrderId,
            renewedByRole: isAdminCaller ? "admin" : "user",
            ...(isAdminCaller
                ? { adminId: actorId, renewedBy: actorId }
                : { userid: actorId, renewedBy: actorId })
        };

        const result = await rentalService.renewRentalOrderService(renewalInput);

        return res.status(200).json({
            success: true,
            message: "Rental order renewed successfully",
            data: result
        });
    } catch (error) {
        console.error("Error in renewRentalOrderController:", error.message);
        const statusCode = /not found/i.test(error.message)
            ? 404
            : (/authorized/i.test(error.message) ? 403 : 400);
        return res.status(statusCode).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = {
    uploadRentalImages,
    createRentalOrderController,
    getAllRentalOrdersController,
    getRentalOrderByIdController,
    getMyRentalOrdersController,
    recordRentalPaymentController,
    updateRentalOrderStatusController,
    renewRentalOrderController
};

