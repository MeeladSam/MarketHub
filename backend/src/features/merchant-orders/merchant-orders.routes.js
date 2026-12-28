const express = require('express');
const controller = require('./merchant-orders.controller');

const router = express.Router();
router.get('/', controller.list);
router.get('/:orderId', controller.details);
router.patch('/:orderId/status', controller.changeStatus);
module.exports = router;
