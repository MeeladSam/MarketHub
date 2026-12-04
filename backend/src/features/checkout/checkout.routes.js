const express = require('express');
const controller = require('./checkout.controller');

const router = express.Router();

router.post('/quote', controller.getQuote);
router.post('/', controller.placeOrder);

module.exports = router;
