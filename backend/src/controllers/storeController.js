'use strict';

const storeService = require('../services/storeService');
const { sendSuccess, sendPaginated } = require('../utils/response');
const { getTenantScope } = require('../utils/tenantScope');

// Express 5 forwards rejected promises to the error middleware, so no try/catch wrapper is needed.

async function listStores(req, res) {
  const { items, pagination } = await storeService.listStores(req.query, getTenantScope(req));
  return sendPaginated(res, items, pagination, 'Stores retrieved successfully');
}

async function getStore(req, res) {
  const store = await storeService.getStoreBySlug(req.params.slug, req.query, getTenantScope(req));
  return sendSuccess(res, store, 'Store retrieved successfully');
}

async function listStoreProducts(req, res) {
  const { items, pagination } = await storeService.listStoreProducts(
    req.params.storeId,
    req.query,
    getTenantScope(req)
  );
  return sendPaginated(res, items, pagination, 'Products retrieved successfully');
}

module.exports = { listStores, getStore, listStoreProducts };