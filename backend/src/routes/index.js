'use strict';

const express = require('express');
const storeRoutes = require('./storeRoutes');
const productRoutes = require('./productRoutes');

const router = express.Router();

router.use('/stores', storeRoutes);
router.use('/products', productRoutes);

module.exports = router;