
'use strict';

const express = require('express');
const searchController = require('../controllers/searchController');

const router = express.Router();

router.get('/stores/:storeId/products/search', searchController.searchStoreProducts);

module.exports = router;
