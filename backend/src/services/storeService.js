'use strict';

const AppError = require('../utils/AppError');
const storeRepository = require('../repositories/storeRepository');
const productRepository = require('../repositories/productRepository');
const { toStore, toProduct } = require('../utils/serializers');
const { isInScope } = require('../utils/tenantScope');

const {
  parsePagination,
  parseSearchTerm,
  parseSlug,
  parseStoreId,
  parseProductId,
  parseIncludes,
  buildPagination,
} = require('../utils/validators');

const { MAX_CART_LINES } = require('../utils/cart.validation');
const STORE_INCLUDES = ['categories'];

async function getMarketplaceStats(scope = null) {
  return storeRepository.getMarketplaceStats(
    scope ? scope.tenantId : null
  );
}

async function listStores(query, scope = null) {
  const { page, limit, offset } = parsePagination(query);
  const q = parseSearchTerm(query.q);

  const { rows, total } = await storeRepository.findAll({
    q,
    tenantId: scope ? scope.tenantId : null,
    limit,
    offset,
  });

  const counts = await storeRepository.countActiveProducts(
    rows.map((row) => Number(row.id))
  );

  return {
    items: rows.map((row) =>
      toStore({
        ...row,
        productCount: counts.get(String(row.id)) ?? 0,
      })
    ),
    pagination: buildPagination(page, limit, total),
  };
}

async function getStoreBySlug(slugParam, query = {}, scope = null) {
  const slug = parseSlug(slugParam);
  const includes = parseIncludes(query.include, STORE_INCLUDES);

  const store = await storeRepository.findBySlug(slug);

  if (!store || !isInScope(scope, store.tenantId)) {
    throw new AppError(404, 'Store not found');
  }

  const counts = await storeRepository.countActiveProducts([
    Number(store.id),
  ]);

  const extras = {};

  if (includes.has('categories')) {
    extras.categories = await storeRepository.findCategories(
      store.id,
      store.tenantId
    );
  }

  return toStore(
    {
      ...store,
      productCount: counts.get(String(store.id)) ?? 0,
    },
    extras
  );
}

async function listStoreProducts(storeIdParam, query, scope = null) {
  const storeId = parseStoreId(storeIdParam);
  const { page, limit, offset } = parsePagination(query);

  const store = await storeRepository.findById(storeId);

  if (!store || !isInScope(scope, store.tenantId)) {
    throw new AppError(404, 'Store not found');
  }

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

async function getCartProducts(storeIdParam, idsParam, scope = null) {
  const storeId = parseStoreId(storeIdParam);
  const ids = typeof idsParam === 'string' ? idsParam.split(',') : [];
  if (!ids.length || ids.length > MAX_CART_LINES) throw new AppError(400, 'Invalid product list');
  const productIds = ids.map(parseProductId);
  const store = await storeRepository.findById(storeId);
  if (!store || !isInScope(scope, store.tenantId)) throw new AppError(404, 'Store not found');
  const rows = await productRepository.findCartProducts(store, productIds);
  return rows.map(row => toProduct(row, store.currency));
}

module.exports = {
  getCartProducts,
  getMarketplaceStats,
  listStores,
  getStoreBySlug,
  listStoreProducts,
};
