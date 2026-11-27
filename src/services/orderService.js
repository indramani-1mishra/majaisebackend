const mongoose = require("mongoose");
const Order = require("../modals/Order");
const Product = require("../modals/Product");
const Equipment = require("../modals/Equipment");

const createDirectOrder = async (userId, data) => {
    const {
        productId,
        equipmentId,
        orderType, // "product", "buy" (equipment), "rent" (equipment)
        quantity = 1,
        durationDays = 30,
        shippingAddress,
        city,
        contactNumber,
        pincode,
        paymentId,
        orderByAdmin,

    } = data;

    if ((!shippingAddress || !city || !contactNumber || !paymentId) && !orderByAdmin) {
        throw new Error("Missing required delivery or payment fields");
    }



    const orderItems = [];
    let totalAmount = 0;

    if (productId) {
        const product = await Product.findById(productId);
        if (!product) {
            throw new Error("Product not found");
        }

        // Check and deduct inventory
        let availableQuantity = product.availableQuantity;
        if (availableQuantity === undefined && product.variants && product.variants.length > 0) {
            availableQuantity = product.variants[0].availableQuantity || 0;
        } else if (availableQuantity === undefined) {
            availableQuantity = 0;
        }

        if (availableQuantity < quantity) {
            throw new Error(`Out of Stock! Only ${availableQuantity} items available.`);
        }

        if (product.availableQuantity !== undefined) {
            product.availableQuantity -= quantity;
        } else if (product.variants && product.variants.length > 0) {
            product.variants[0].availableQuantity -= quantity;
            product.markModified('variants');
        }
        await product.save();

        let unitPrice = product.price;
        if (unitPrice === undefined && product.variants && product.variants.length > 0) {
            const firstVar = product.variants[0];
            unitPrice = firstVar.discountPrice || firstVar.Price || firstVar.price || 0;
        } else if (unitPrice === undefined) {
            unitPrice = 0;
        }

        const totalPrice = unitPrice * quantity;
        totalAmount = totalPrice;

        orderItems.push({
            productId: product._id,
            itemType: "product",
            quantity,
            unitPrice,
            totalPrice,
            status: "pending"
        });

    } else if (equipmentId) {
        const equipment = await Equipment.findById(equipmentId);
        if (!equipment) {
            throw new Error("Equipment not found");
        }

        let unitPrice = 0;
        // let depositAmount = orderType === "rent" ? (equipment.bookingAmount || 500) : 0;

        const gst = Number(equipment.gstpercentage || 0);
        const round2 = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
        if (orderType === "buy") {
            unitPrice = equipment.finalpurchasePrice ?? round2((equipment.purchasePrice || 0) * (1 + gst / 100));
        } else {
            unitPrice = equipment.finalRentalPricePerMonth ?? round2((equipment.rentPricePerMonth || 0) * (1 + gst / 100));
        }

        const totalPrice = (unitPrice * quantity);
        totalAmount = totalPrice;

        orderItems.push({
            equipmentId: equipment._id,
            itemType: orderType === "buy" ? "equipment_buy" : "equipment_rent",
            quantity,
            unitPrice,
            totalPrice,
            status: "pending",
            rentDetails: orderType === "rent" ? {
                startDate: new Date(),
                endDate: new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000),
                durationDays,
                renewalHistory: []
            } : undefined
        });
    } else {
        throw new Error("Either productId or equipmentId must be provided");
    }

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
            userId,
            referenceType: "Order",
            amount: totalAmount,
            status: status,
            paymentMethod: paymentMethod,
            trackingId: paymentId || tempOrderId
        });
    }

    const order = await Order.create({
        userId,
        items: orderItems,
        totalAmount,
        paymentId: txn._id, // Save transaction ObjectId
        paymentStatus: txn.status === "success" ? "paid" : "pending",
        shippingAddress,
        city,
        contactNumber,
        pincode
    });

    txn.referenceId = order._id;
    await txn.save();

    return order;
};

const getUserOrders = async (userId) => {
    return await Order.find({ userId })
        .populate("items.productId")
        .populate("items.equipmentId")
        .sort({ createdAt: -1 });
};

const getAllOrders = async (query = {}) => {
    return await Order.find(query)
        .populate("userId", "name email phone")
        .populate("items.productId")
        .populate("items.equipmentId")
        .sort({ createdAt: -1 });
};

const getOrderById = async (orderId) => {
    const order = await Order.findById(orderId)
        .populate("userId", "name email phone")
        .populate("items.productId")
        .populate("items.equipmentId");
    if (!order) {
        throw new Error("Order not found");
    }
    return order;
};

const updateOrderStatus = async (orderId, itemId, status) => {
    const order = await Order.findById(orderId);
    if (!order) {
        throw new Error("Order not found");
    }

    if (itemId) {
        const item = order.items.id(itemId);
        if (!item) {
            throw new Error("Order item not found");
        }
        item.status = status;
    } else {
        // Update status for all items in the order
        order.items.forEach(item => {
            item.status = status;
        });
    }

    await order.save();
    return order;
};

const renewRental = async (orderId, itemId, durationDays, amountPaid, paymentId) => {
    const order = await Order.findById(orderId);
    if (!order) {
        throw new Error("Order not found");
    }

    const item = order.items.id(itemId);
    if (!item) {
        throw new Error("Order item not found");
    }

    if (item.itemType !== "equipment_rent") {
        throw new Error("Selected item is not a rented equipment");
    }

    if (!item.rentDetails) {
        item.rentDetails = {
            startDate: new Date(),
            endDate: new Date(),
            durationDays: 0,
            depositAmount: 0,
            renewalHistory: []
        };
    }

    const currentEndDate = item.rentDetails.endDate ? new Date(item.rentDetails.endDate) : new Date();
    // Start renewal from the current end date, or today if already expired
    const baseDate = currentEndDate > new Date() ? currentEndDate : new Date();
    const newEndDate = new Date(baseDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

    item.rentDetails.renewalHistory.push({
        startDate: baseDate,
        endDate: newEndDate,
        durationDays,
        amountPaid,
        paymentId,
        renewedAt: new Date()
    });

    item.rentDetails.endDate = newEndDate;
    item.rentDetails.durationDays = (item.rentDetails.durationDays || 0) + durationDays;

    await order.save();
    return order;
};

module.exports = {
    createDirectOrder,
    getUserOrders,
    getAllOrders,
    getOrderById,
    updateOrderStatus,
    renewRental
};
