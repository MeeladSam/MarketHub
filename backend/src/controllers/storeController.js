'use strict';

const storeService = require('../services/storeService');
const { sendSuccess, sendPaginated } = require('../utils/response');
const { getTenantScope } = require('../utils/tenantScope');

async function getMarketplaceStats(req, res) {
  const stats = await storeService.getMarketplaceStats(
    getTenantScope(req)
  );

  return sendSuccess(
    res,
    stats,
    'Marketplace statistics retrieved successfully'
  );
}

async function listStores(req, res) {
  const { items, pagination } = await storeService.listStores(
    req.query,
    getTenantScope(req)
  );

  return sendPaginated(
    res,
    items,
    pagination,
    'Stores retrieved successfully'
  );
}

async function getStore(req, res) {
  const store = await storeService.getStoreBySlug(
    req.params.slug,
    req.query,
    getTenantScope(req)
  );

  return sendSuccess(res, store, 'Store retrieved successfully');
}

async function listStoreProducts(req, res) {
  const { items, pagination } = await storeService.listStoreProducts(
    req.params.storeId,
    req.query,
    getTenantScope(req)
  );

  return sendPaginated(
    res,
    items,
    pagination,
    'Products retrieved successfully'
  );
}

async function getCartProducts(req, res) {
  const products = await storeService.getCartProducts(req.params.storeId, req.query.ids, getTenantScope(req));
  return sendSuccess(res, products);
}

module.exports = {
  getCartProducts,
  getMarketplaceStats,
  listStores,
  getStore,
  listStoreProducts,
};
