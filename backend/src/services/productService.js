'use strict';

const AppError = require('../utils/AppError');
const productRepository = require('../repositories/productRepository');
const { toProduct, toProductDetail } = require('../utils/serializers');
const { parseProductId } = require('../utils/validators');

const RELATED_LIMIT = 4;

async function getProduct(productIdParam) {
  const productId = parseProductId(productIdParam);

  const row = await productRepository.findActiveById(productId);
  if (!row) throw new AppError(404, 'Product not found');

  return toProductDetail(row);
}

async function getRelatedProducts(productIdParam) {
  const productId = parseProductId(productIdParam);

  const current = await productRepository.findActiveById(productId);
  if (!current) throw new AppError(404, 'Product not found');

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