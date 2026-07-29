const ProductOrder = require("../modals/ProductOrder");
const Product = require("../modals/Product");

const createDirectBuyOrder = async (userId, data) => {
    const { productId, quantity, shippingAddress, city, contactNumber, paymentId } = data;

    if (!productId || !quantity || !shippingAddress || !city || !contactNumber || !paymentId) {
        throw new Error("Missing required fields for direct buy");
    }

    const product = await Product.findById(productId);
    if (!product) {
        throw new Error("Product not found");
    }

    let availableQuantity = product.availableQuantity;
    if (availableQuantity === undefined && product.variants && product.variants.length > 0) {
        availableQuantity = product.variants[0].availableQuantity || 0;
    } else if (availableQuantity === undefined) {
        availableQuantity = 0;
    }

    if (availableQuantity < quantity) {
        throw new Error(`Out of Stock! Only ${availableQuantity} items available.`);
    }

    // Deduct inventory
    if (product.availableQuantity !== undefined) {
        product.availableQuantity -= quantity;
    } else if (product.variants && product.variants.length > 0) {
        product.variants[0].availableQuantity -= quantity;
        product.markModified('variants');
    }
    await product.save();

    // Create Order
    let unitPrice = product.price;
    if (unitPrice === undefined && product.variants && product.variants.length > 0) {
        const firstVar = product.variants[0];
        unitPrice = firstVar.discountPrice || firstVar.Price || firstVar.price || 0;
    } else if (unitPrice === undefined) {
        unitPrice = 0;
    }

    const totalPrice = unitPrice * quantity;
    const order = await ProductOrder.create({
        userId,
        productId,
        quantity,
        totalPrice,
        shippingAddress,
        city,
        contactNumber,
        paymentId,
        status: "pending"
    });

    return order;
};

const getUserOrders = async (userId) => {
    return await ProductOrder.find({ userId }).populate("productId").sort({ createdAt: -1 });
};

const getAllOrders = async () => {
    return await ProductOrder.find().populate("productId userId").sort({ createdAt: -1 });
};

const updateOrderStatus = async (orderId, status) => {
    return await ProductOrder.findByIdAndUpdate(orderId, { status }, { new: true });
};

module.exports = {
    createDirectBuyOrder,
    getUserOrders,
    getAllOrders,
    updateOrderStatus
};
