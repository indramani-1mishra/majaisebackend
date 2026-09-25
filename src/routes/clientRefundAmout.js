const express = require('express');
const clientPayementRefundRouter = express.Router();
const clientRefundController = require('../controllers/clientRefundPayment');
const { authMiddleware, isPermission } = require('../middleware/authmiddleware');

clientPayementRefundRouter.post('/', authMiddleware, isPermission("payment", "create"), clientRefundController.createRefund);
clientPayementRefundRouter.get('/', authMiddleware, isPermission("payment", "view"), clientRefundController.getAllRefund);
clientPayementRefundRouter.get('/:id', authMiddleware, isPermission("payment", "view"), clientRefundController.getRefund);
clientPayementRefundRouter.get('/:type/:id', authMiddleware, isPermission("payment", "view"), clientRefundController.getRefund);
clientPayementRefundRouter.put('/:id', authMiddleware, isPermission("payment", "update"), clientRefundController.updateRefund);
clientPayementRefundRouter.delete('/:id', authMiddleware, isPermission("payment", "delete"), clientRefundController.deleteRefund);

module.exports = clientPayementRefundRouter;