'use strict';

const AppError = require('../utils/AppError');
const productRepository = require('../repositories/productRepository');
const { toProduct, toProductDetail } = require('../utils/serializers');
const { isInScope } = require('../utils/tenantScope');
const { parseProductId } = require('../utils/validators');

const RELATED_LIMIT = 4;

async function loadVisibleProduct(productIdParam, scope) {
  const productId = parseProductId(productIdParam);

  const row = await productRepository.findActiveById(productId);
  if (!row || !isInScope(scope, row.tenantId)) throw new AppError(404, 'Product not found');
  return row;
}

async function getProduct(productIdParam, scope = null) {
  return toProductDetail(await loadVisibleProduct(productIdParam, scope));
}

async function getRelatedProducts(productIdParam, scope = null) {
  const current = await loadVisibleProduct(productIdParam, scope);

  const rows = await productRepository.findRelated({
    storeId: current.storeId,
    tenantId: current.tenantId,
    productId: current.id,
    category: current.category ?? null,
    limit: RELATED_LIMIT,
  });

  return { items: rows.map((row) => toProduct(row, current.storeCurrency)) };
}

module.exports = { getProduct, getRelatedProducts };
