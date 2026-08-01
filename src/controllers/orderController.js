const orderService = require("../services/orderService");

const createDirectOrderController = async (req, res) => {
    try {
        const userId = req.user.id || req.user._id;
        const order = await orderService.createDirectOrder(userId, req.body);
        return res.status(201).json({
            success: true,
            message: "Direct order created successfully",
            data: order
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

const getMyOrdersController = async (req, res) => {
    try {
        const userId = req.user.id || req.user._id;
        const orders = await orderService.getUserOrders(userId);

        // Format items with clear display labels
        const formattedOrders = orders.map(order => {
            const items = order.items.map(item => {
                let label = "Product";
                let name = "";
                let image = "";

                if (item.itemType === "equipment_buy") {
                    label = "Purchased Equipment";
                } else if (item.itemType === "equipment_rent") {
                    label = "Rented Equipment";
                }

                if (item.itemType === "product" && item.productId) {
                    name = item.productId.name;
                    image = item.productId.pic || item.productId.image || "";
                } else if (item.equipmentId) {
                    name = item.equipmentId.name;
                    image = item.equipmentId.pic || "";
                }

                return {
                    itemId: item._id,
                    type: item.itemType,
                    label,
                    name,
                    image,
                    quantity: item.quantity,
                    unitPrice: item.unitPrice,
                    totalPrice: item.totalPrice,
                    status: item.status,
                    rentDetails: item.rentDetails
                };
            });

            return {
                orderId: order._id,
                paymentId: order.paymentId,
                paymentStatus: order.paymentStatus,
                totalAmount: order.totalAmount,
                shippingAddress: order.shippingAddress,
                city: order.city,
                contactNumber: order.contactNumber,
                pincode: order.pincode,
                createdAt: order.createdAt,
                items
            };
        });

        return res.status(200).json({
            success: true,
            data: formattedOrders
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

const getAllOrdersController = async (req, res) => {
    try {
        const orders = await orderService.getAllOrders(req.query);
        return res.status(200).json({
            success: true,
            data: orders
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

const getOrderByIdController = async (req, res) => {
    try {
        const { id } = req.params;
        const order = await orderService.getOrderById(id);
        return res.status(200).json({
            success: true,
            data: order
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

const updateOrderStatusController = async (req, res) => {
    try {
        const { id } = req.params; // Order ID
        const { itemId, status } = req.body;

        if (!status) {
            return res.status(400).json({
                success: false,
                message: "Status is required"
            });
        }

        const updatedOrder = await orderService.updateOrderStatus(id, itemId, status);
        return res.status(200).json({
            success: true,
            message: "Order status updated successfully",
            data: updatedOrder
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

const renewRentalController = async (req, res) => {
    try {
        const { orderId, itemId, durationDays, amountPaid, paymentId } = req.body;

        if (!orderId || !itemId || !durationDays || !amountPaid || !paymentId) {
            return res.status(400).json({
                success: false,
                message: "Missing renewal fields: orderId, itemId, durationDays, amountPaid, and paymentId are required"
            });
        }

        const updatedOrder = await orderService.renewRental(orderId, itemId, Number(durationDays), Number(amountPaid), paymentId);
        return res.status(200).json({
            success: true,
            message: "Rental renewed successfully",
            data: updatedOrder
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

module.exports = {
    createDirectOrderController,
    getMyOrdersController,
    getAllOrdersController,
    getOrderByIdController,
    updateOrderStatusController,
    renewRentalController
};
