
'use strict';

const express = require('express');
const storeController = require('../controllers/storeController');

const router = express.Router();

router.get('/stats', storeController.getMarketplaceStats);
router.get('/', storeController.listStores);
router.get('/:storeId/products', storeController.listStoreProducts);
router.get('/:slug', storeController.getStore);

module.exports = router;
