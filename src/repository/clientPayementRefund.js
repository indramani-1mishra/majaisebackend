const ClientPaymentRefund = require('../modals/clientRefundModal');

const createRefund = async (data) => {
    const { client, jobCard, amount, reason, status } = data;
    const refund = new ClientPaymentRefund({
        client,
        jobCard,
        amount,
        reason,
        status,

    });
    await refund.save();
    return refund;
};

const getRefund = async (id, type) => {
    if (type == "client") {
        const refund = await ClientPaymentRefund.find({ client: id }).populate('client').populate('jobCard');
        return refund;
    }
    else if (type == "jobcard") {
        const refund = await ClientPaymentRefund.find({ jobCard: id }).populate('client').populate('jobCard');
        return refund;
    }
    else {
        const refund = await ClientPaymentRefund.findById(id).populate('client').populate('jobCard');
        return refund;
    }

};

const updateRefund = async (id, data) => {
    const refund = await ClientPaymentRefund.findByIdAndUpdate(id, data, { returnDocument: 'after' }).populate('client').populate('jobCard');
    return refund;
};

const deleteRefund = async (id) => {
    const refund = await ClientPaymentRefund.findByIdAndDelete(id).populate('client').populate('jobCard');
    return refund;
};
const getAllRefund = async () => {
    const refund = await ClientPaymentRefund.find().populate('client').populate('jobCard');
    return refund;
};

module.exports = {
    createRefund,
    getRefund,
    updateRefund,
    deleteRefund,
    getAllRefund
};