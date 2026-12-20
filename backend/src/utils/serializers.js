'use strict';

/**
 * Maps repository rows to the JSON shape the React frontend already uses
 * (see src/data/stores.js and src/data/products.js).
 *
 * Fields the database does NOT have are always present as null (or []) so the frontend
 * never reads `undefined`. Nothing here is invented: null means "not available".
 * `tenantId` is deliberately never serialized; it is used server-side for isolation only.
 */

const toIso = (value) => {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const toNumberOrNull = (value) => {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

// Store fields the frontend expects but MySQL does not have.
const storeUnavailable = () => ({
  tagline: null,
  description: null,
  category: null,
  location: null,
  since: null,
  rating: null,
  reviews: null,
  accent: null,
  accentSoft: null,
  logo: null,
  banner: null,
  highlights: [],
});

// Product fields the frontend expects but MySQL does not have.
const productUnavailable = () => ({
  description: null,
  image: null,
  images: [],
  rating: null,
  reviews: null,
  compareAt: null,
  badge: null,
});

function toStore(row, extras = {}) {
  return {
    id: String(row.id),
    slug: row.slug,
    name: row.name,
    currency: row.currency,
    createdAt: toIso(row.createdAt),
    productCount: toNumberOrNull(row.productCount),
    ...storeUnavailable(),
    ...extras,
  };
}

function toProduct(row, currency) {
  const stock = toNumberOrNull(row.stockQty);
  return {
    id: String(row.id),
    storeId: String(row.storeId),
    sku: row.sku,
    name: row.title,
    title: row.title,
    category: row.category ?? null,
    price: toNumberOrNull(row.price),
    currency: currency ?? null,
    stock,
    inStock: stock !== null && stock > 0,
    createdAt: toIso(row.createdAt),
    ...productUnavailable(),
  };
}

/** Compact store block embedded in the product detail response. */
function toStoreSummary(row) {
  return {
    id: String(row.storeId),
    slug: row.storeSlug,
    name: row.storeName,
    currency: row.storeCurrency,
    ...storeUnavailable(),
  };
}

function toProductDetail(row) {
  return { ...toProduct(row, row.storeCurrency), store: toStoreSummary(row) };
}

module.exports = { toStore, toProduct, toProductDetail };
