const mongoose = require('mongoose');
const clientRefundSchema = new mongoose.Schema({
    client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client' },
    jobCard: { type: mongoose.Schema.Types.ObjectId, ref: 'JobCard' },
    amount: { type: Number, required: true },
    reason: { type: String, required: true },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    refundDate: { type: Date, default: Date.now },

}, {
    timestamps: true
});
module.exports = mongoose.model('ClientRefund', clientRefundSchema);