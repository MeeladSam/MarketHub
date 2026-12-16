'use strict';

const AppError = require('../utils/AppError');
const storeRepository = require('../repositories/storeRepository');
const productRepository = require('../repositories/productRepository');
const { toStore, toProduct } = require('../utils/serializers');
const {
  parsePagination,
  parseSearchTerm,
  parseSlug,
  parseStoreId,
  buildPagination,
} = require('../utils/validators');

async function listStores(query) {
  const { page, limit, offset } = parsePagination(query);
  const q = parseSearchTerm(query.q);

  const { rows, total } = await storeRepository.findAll({ q, limit, offset });

  return {
    items: rows.map((row) => toStore(row)),
    pagination: buildPagination(page, limit, total),
  };
}

async function getStoreBySlug(slugParam) {
  const slug = parseSlug(slugParam);

  const store = await storeRepository.findBySlug(slug);
  if (!store) throw new AppError(404, 'Store not found');

  const categories = await storeRepository.findCategories(store.id, store.tenantId);
  return toStore(store, { categories });
}

async function listStoreProducts(storeIdParam, query) {
  const storeId = parseStoreId(storeIdParam);
  const { page, limit, offset } = parsePagination(query);

  const store = await storeRepository.findById(storeId);
  if (!store) throw new AppError(404, 'Store not found');

  // tenantId comes from the stores row, so products are scoped to this store AND its tenant.
  const { rows, total } = await productRepository.findActiveByStore({
    storeId: store.id,
    tenantId: store.tenantId,
    limit,
    offset,
  });

  return {
    items: rows.map((row) => toProduct(row, store.currency)),
    pagination: buildPagination(page, limit, total),
  };
}

module.exports = { listStores, getStoreBySlug, listStoreProducts };