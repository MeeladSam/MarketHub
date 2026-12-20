'use strict';

const express = require('express');
const searchController = require('../controllers/searchController');

const router = express.Router();

router.get('/stores/:storeId/products/search', searchController.searchStoreProducts);

router.get('/stores/:storeId/cart-products', require('../controllers/storeController').getCartProducts);

module.exports = router;
