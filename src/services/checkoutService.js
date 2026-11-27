const mongoose = require("mongoose");
const Cart = require("../modals/cartmodel");
const Enquiry = require("../modals/enqueryModel");
const JobCard = require("../modals/jobcartModel");
const EquipmentOrder = require("../modals/EquipmentOrder");
const Service = require("../modals/serviceModel");
const ProductOrder = require("../modals/ProductOrder");
const Order = require("../modals/Order");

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
const processCheckoutService = async (userId, checkoutData) => {
    try {
        const {
            paymentId,
            shippingAddress,
            city,
            contactNumber,
            pincode,
            servicesData,
            equipmentsData
        } = checkoutData;

        // Secure Verification check of the paymentId from Kotak / CCAvenue
        if (paymentId && !paymentId.startsWith("pay_razorpay_sim_") && !paymentId.startsWith("pay_direct_")) {
            const PaymentTransaction = require("../modals/PaymentTransaction");
            const txn = await PaymentTransaction.findOne({
                $or: [
                    { orderId: paymentId },
                    { trackingId: paymentId }
                ]
            });

            if (!txn || txn.status !== "success") {
                throw new Error("Payment verification failed. No successful transaction found for the provided payment ID.");
            }
        }

        // 1. Fetch Cart
        const cart = await Cart.findOne({ userId })
            .populate("items.serviceId")
            .populate("equipments.equipmentId")
            .populate("products.productId");
        if (!cart) {
            throw new Error("Cart not found");
        }

        if (cart.items.length === 0 && cart.equipments.length === 0 && (!cart.products || cart.products.length === 0)) {
            throw new Error("Cart is empty");
        }

        const generatedJobCards = [];
        const generatedEquipmentOrders = [];

        // 2. Process Services
        for (const item of cart.items) {
            const serviceObj = item.serviceId;
            const serviceIdStr = serviceObj._id.toString();

            // Match dynamic data passed from frontend for this specific service
            const data = servicesData && servicesData[serviceIdStr] ? servicesData[serviceIdStr] : null;

            if (!data) {
                throw new Error(`Checkout data missing for service: ${serviceObj.name}`);
            }

            const { normalizeBookingSkills } = require("../utils/serviceSkillsHelper");
            const rawSkills = data.skills || data.requestedSkills || data.patientDetails?.skills || data.patientDetails?.requestedSkills || item.skills || item.requestedSkills || [];
            const { skills: normalizedSkillIds, requestedSkills: normalizedSkillNames } = await normalizeBookingSkills(rawSkills);

            // Create an Auto-Approved Enquiry (Required by architecture)
            const newEnquiry = await Enquiry.create({
                enquiryType: "serviceEnquery",
                name: data.patientDetails?.name || "Patient",
                email: "checkout@app.com",
                phone: data.patientDetails?.phone || contactNumber,
                city: data.patientDetails?.city || city,
                address: data.patientDetails?.address || shippingAddress,
                landmark: data.patientDetails?.landmark,
                pincode: data.patientDetails?.pincode,
                patientName: data.patientDetails?.name,
                age: data.patientDetails?.age || 0,
                gender: data.patientDetails?.gender || "male",
                alternateNumber: data.patientDetails?.alternateNumber,
                startDate: data.serviceStart,
                prefreredReligion: data.prefreredReligion,
                preferredShift: data.preferredShift,
                requestedSkills: normalizedSkillNames,
                skills: normalizedSkillIds,
                instruction: data.instruction,
                description: data.description,
                message: data.instruction || "Auto-generated from Unified Checkout",
                service: serviceObj._id,
                serviceName: serviceObj.name,
                enquiryFor: data.enquiryFor || "Self",
                serviceDuration: data.serviceDuration || 30,
                packageType: data.serviceDetails?.plan || "basic",
                status: "approved"
            });

            // Create the JobCard automatically
            const newJobCard = await JobCard.create({
                userId: userId || null,
                inquiryId: newEnquiry._id,
                patientDetails: {
                    name: data.patientDetails?.name || "Patient",
                    age: data.patientDetails?.age || 0,
                    gender: data.patientDetails?.gender || "male",
                    address: data.patientDetails?.address || shippingAddress,
                    landmark: data.patientDetails?.landmark || "",
                    city: data.patientDetails?.city || city,
                    pincode: data.patientDetails?.pincode || pincode,
                    phone: data.patientDetails?.phone || contactNumber,
                    alternateNumber: data.patientDetails?.alternateNumber || "",
                    requestedSkills: normalizedSkillNames,
                    skills: normalizedSkillIds
                },
                serviceDetails: {
                    service: serviceObj._id,
                    plan: data.serviceDetails?.plan || "basic",
                    timing: data.serviceDetails?.timing || "12hr"
                },
                serviceStart: normalizeDateOnly(data.serviceStart) || new Date(),
                prefreredReligion: data.prefreredReligion || "",
                preferredShift: data.serviceDetails?.timing === "12hr" ? (data.preferredShift || "") : "",
                requestedSkills: normalizedSkillNames,
                skills: normalizedSkillIds,
                instruction: data.instruction || "",
                patientDescription: data.description || "",
                perDayCustomerCost: data.perDayCustomerCost || 0,
                customerPaymentCycleDays: data.customerPaymentCycleDays || 30,
                perDayNurseCost: 0,
                nursePaymentCycleDays: 30,
                status: "pending",
                isAssigned: false
            });

            generatedJobCards.push(newJobCard);

            try {
                const { syncJobCardTransactions } = require("./jobcartservice");
                await syncJobCardTransactions(newJobCard._id);
            } catch (syncErr) {
                console.error("Failed to sync transactions on jobcard creation during checkout:", syncErr.message);
            }
        }

        const orderItems = [];
        let totalAmount = 0;

        // 3. Process Equipments
        for (const eqItem of cart.equipments) {
            const equipmentObj = eqItem.equipmentId;
            const equipmentIdStr = equipmentObj._id.toString();

            const eqData = equipmentsData && equipmentsData[equipmentIdStr] ? equipmentsData[equipmentIdStr] : {};

            let unitPrice = 0;
            let depositAmount = eqItem.orderType === "rent" ? (equipmentObj.bookingAmount || eqData.bookingAmountPaid || 500) : 0;
            let durationDays = eqItem.durationDays || 30; // default rental duration

            const gst = Number(equipmentObj.gstpercentage || 0);
            const round2 = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
            if (eqItem.orderType === "buy") {
                unitPrice = equipmentObj.finalpurchasePrice ?? round2((equipmentObj.purchasePrice || equipmentObj.price || 0) * (1 + gst / 100));
            } else {
                unitPrice = equipmentObj.finalRentalPricePerMonth ?? round2((equipmentObj.rentPricePerMonth || 0) * (1 + gst / 100));
            }

            const itemTotalPrice = (unitPrice * eqItem.quantity) + depositAmount;
            totalAmount += itemTotalPrice;

            orderItems.push({
                equipmentId: equipmentObj._id,
                itemType: eqItem.orderType === "buy" ? "equipment_buy" : "equipment_rent",
                quantity: eqItem.quantity,
                unitPrice: unitPrice,
                totalPrice: itemTotalPrice,
                status: "pending",
                rentDetails: eqItem.orderType === "rent" ? {
                    startDate: new Date(),
                    endDate: new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000),
                    durationDays: durationDays,
                    depositAmount: depositAmount,
                    renewalHistory: []
                } : undefined
            });
        }

        // 4. Process Products
        for (const pItem of cart.products) {
            const productObj = pItem.productId;
            const productIdStr = productObj._id.toString();

            if (productObj.availableQuantity !== undefined && productObj.availableQuantity !== null) {
                if (productObj.availableQuantity < pItem.quantity) {
                    throw new Error(`Out of Stock! Only ${productObj.availableQuantity} items available for ${productObj.name}.`);
                }
                productObj.availableQuantity -= pItem.quantity;
                await productObj.save();
            }

            let unitPrice = productObj.price;
            if (unitPrice === undefined || unitPrice === null) {
                if (productObj.variants && productObj.variants.length > 0) {
                    const firstVar = productObj.variants[0];
                    unitPrice = firstVar.discountPrice || firstVar.Price || firstVar.price || 0;
                } else {
                    unitPrice = 0;
                }
            }
            const itemTotalPrice = unitPrice * pItem.quantity;
            totalAmount += itemTotalPrice;

            orderItems.push({
                productId: productObj._id,
                itemType: "product",
                quantity: pItem.quantity,
                unitPrice: unitPrice,
                totalPrice: itemTotalPrice,
                status: "pending"
            });
        }

        // 5. Create the single consolidated Order
        let createdOrder = null;
        if (orderItems.length > 0) {
            const PaymentTransaction = require("../modals/PaymentTransaction");
            let txn = null;

            if (paymentId && mongoose.isValidObjectId(paymentId)) {
                txn = await PaymentTransaction.findById(paymentId);
            } else if (paymentId) {
                txn = await PaymentTransaction.findOne({
                    $or: [
                        { orderId: paymentId },
                        { trackingId: paymentId }
                    ]
                });
            }

            if (!txn) {
                const tempOrderId = `ORD-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
                let status = "pending";
                let paymentMethod = "card";
                if (paymentId && paymentId.startsWith("pay_direct_cod_")) {
                    status = "pending";
                    paymentMethod = "cash";
                } else if (paymentId && (paymentId.startsWith("pay_direct_online_") || paymentId.startsWith("pay_razorpay_sim_"))) {
                    status = "success";
                    paymentMethod = "card";
                }

                txn = await PaymentTransaction.create({
                    orderId: tempOrderId,
                    userId: userId,
                    referenceType: "Order",
                    amount: totalAmount,
                    status: status,
                    paymentMethod: paymentMethod,
                    trackingId: paymentId || tempOrderId
                });
            }

            createdOrder = await Order.create({
                userId: userId,
                items: orderItems,
                totalAmount: totalAmount,
                paymentId: txn._id, // Save transaction ObjectId
                paymentStatus: txn.status === "success" ? "paid" : "pending",
                shippingAddress: shippingAddress,
                city: city,
                contactNumber: contactNumber,
                pincode: pincode
            });

            txn.referenceId = createdOrder._id;
            await txn.save();
        }

        // 6. Empty the Cart completely
        cart.items = [];
        cart.equipments = [];
        cart.products = [];
        await cart.save();

        return {
            success: true,
            jobCards: generatedJobCards,
            order: createdOrder
        };

    } catch (error) {
        throw error;
    }
};

module.exports = {
    processCheckoutService
};
