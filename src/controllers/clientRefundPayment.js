const ClientResfundService = require('../services/ClientResfundService');

const createRefund = async (req, res) => {
    try {
        const { amount, reason, status } = req?.body;
        const clientId = req?.body?.clientId || req?.body?.clientid;
        const jobCardId = req?.body?.jobCardId || req?.body?.jobCardid;
        console.log(clientId, jobCardId, amount, reason, status);
        const refund = await ClientResfundService.createRefund({ clientId, jobCardId, amount, reason, status });
        res.status(201).json({
            status: "success",
            data: refund,
            message: "Refunded successfully"
        });
    } catch (error) {
        console.log(error);
        res.status(400).json({
            status: "error",
            message: error.message,
            success: false
        });
    }
};

const getRefund = async (req, res) => {
    try {
        const refund = await ClientResfundService.getRefund(req.params.id, req.params.type);
        res.status(200).json(refund);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};


const updateRefund = async (req, res) => {
    try {
        const refund = await ClientResfundService.updateRefund(req.params.id, req.body);
        res.status(200).json(refund);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};

const deleteRefund = async (req, res) => {
    try {
        const refund = await ClientResfundService.deleteRefund(req.params.id);
        res.status(200).json(refund);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};

const getAllRefund = async (req, res) => {
    try {
        const refund = await ClientResfundService.getAllRefund();
        res.status(200).json(refund);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};

module.exports = {
    createRefund,
    getRefund,
    updateRefund,
    deleteRefund,
    getAllRefund
};
