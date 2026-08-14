const express = require('express');
const clientPayementRefundRouter = express.Router();
const clientRefundController = require('../controllers/clientRefundPayment');
const { authMiddleware } = require('../middleware/authmiddleware');


clientPayementRefundRouter.post('/', clientRefundController.createRefund);
clientPayementRefundRouter.get('/', authMiddleware, clientRefundController.getAllRefund);
clientPayementRefundRouter.get('/:id', authMiddleware, clientRefundController.getRefund);
clientPayementRefundRouter.get('/:type/:id', authMiddleware, clientRefundController.getRefund);
clientPayementRefundRouter.put('/:id', authMiddleware, clientRefundController.updateRefund);
clientPayementRefundRouter.delete('/:id', authMiddleware, clientRefundController.deleteRefund);

module.exports = clientPayementRefundRouter;