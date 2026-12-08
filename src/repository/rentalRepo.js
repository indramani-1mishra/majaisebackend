class RentalRepo {
    #rentalOrderModal;

    constructor(rentalOrderModal) {
        this.#rentalOrderModal = rentalOrderModal;
    }

    // 1. Create a new rental order
    async createRentalOrder(data) {
        return await this.#rentalOrderModal.create(data);
    }

    // 2. Get all rental orders with filters, pagination, and population
    async getAllRentalOrders(filter = {}, options = {}) {
        const { page = 1, limit = 20, sort = { createdAt: -1 } } = options;
        const skip = (page - 1) * limit;

        const query = this.#rentalOrderModal.find(filter)
            .populate('userid', 'name phone email')
            .populate('items.equipmentId', 'name rentPricePerMonth finalRentalPricePerMonth gstpercentage hsnnumber isRentable pic')
            .populate('paymentTransaction.paymentId')
            .sort(sort)
            .skip(skip)
            .limit(limit);

        const [orders, totalCount] = await Promise.all([
            query.lean(),
            this.#rentalOrderModal.countDocuments(filter)
        ]);

        return { orders, totalCount, page, totalPages: Math.ceil(totalCount / limit) };
    }

    // 3. Get single order by MongoDB ID
    async getRentalOrderById(id) {
        return await this.#rentalOrderModal.findById(id)
            .populate('userid', 'name phone email')
            .populate('items.equipmentId')
            .populate('paymentTransaction.paymentId')
            .lean();
    }

    // 4. Get order by Order Number (e.g., SH-RNT-123456)
    async getRentalOrderByOrderNumber(rentalOrderNumber) {
        return await this.#rentalOrderModal.findOne({ rentalOrderNumber })
            .populate('userid', 'name phone email')
            .populate('items.equipmentId')
            .populate('paymentTransaction.paymentId')
            .lean();
    }

    // 5. Get orders by Client ID (For client dashboard "My Rentals")
    async getRentalOrdersByUserId(userid) {
        return await this.#rentalOrderModal.find({ userid })
            .populate('items.equipmentId', 'name pic rentPricePerMonth finalRentalPricePerMonth gstpercentage hsnnumber isRentable')
            .sort({ createdAt: -1 })
            .lean();
    }

    // 6. Update rental order by ID
    async updateRentalOrder(id, data) {
        return await this.#rentalOrderModal.findByIdAndUpdate(
            id,
            { $set: data },
            {
                returnDocument: "after",
                runValidators: true
            }
        );
    }

    // 7. Add a payment transaction to the order
    async addPaymentToOrder(orderId, paymentData, session = null) {
        const updateSet = {
            remainingAmount: paymentData.remainingAmount,
            paymentStatus: paymentData.remainingAmount <= 0 ? 'paid' : 'partialpaid'
        };

        if (paymentData.paymentId) {
            updateSet.paymentId = paymentData.paymentId;
        }

        if (paymentData.isAdvance || Number(paymentData.paidAmount || 0) > 0) {
            updateSet.isAdvanceAmountPaid = true;
        }

        return await this.#rentalOrderModal.findByIdAndUpdate(
            orderId,
            {
                $push: { paymentTransaction: paymentData },
                $inc: { paidAmount: paymentData.paidAmount },
                $set: updateSet
            },
            {
                returnDocument: "after",
                runValidators: true,
                session
            }
        );
    }

    // 8. Delete a rental order by ID
    async deleteRentalOrder(id) {
        return await this.#rentalOrderModal.findByIdAndDelete(id);
    }

    async checkEquipmentByUserId(userId, equipmentId) {
        return await this.#rentalOrderModal.findOne({
            userid: userId,
            items: { $elemMatch: { equipmentId: equipmentId } }
        }).lean();
    }


    async additemsToRentalOrder(orderId, items) {
        return await this.#rentalOrderModal.findByIdAndUpdate(
            orderId,
            { $push: { items: items } },
            {
                returnDocument: "after",
                runValidators: true
            }
        );
    }

    // 9. Atomically apply a rental renewal (items, extended end date, accounting totals, payment & renewal history)
    async recordRentalRenewal(orderId, { setFields = {}, paymentEntry = null, renewalEntry = null }, session = null) {
        const updateDoc = { $set: setFields };
        const pushDoc = {};
        if (paymentEntry) pushDoc.paymentTransaction = paymentEntry;
        if (renewalEntry) pushDoc.renewalHistory = renewalEntry;
        if (Object.keys(pushDoc).length > 0) {
            updateDoc.$push = pushDoc;
        }

        return await this.#rentalOrderModal.findByIdAndUpdate(
            orderId,
            updateDoc,
            {
                returnDocument: "after",
                runValidators: true,
                session
            }
        );
    }

}

module.exports = RentalRepo;
