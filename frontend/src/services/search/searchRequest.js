// src/services/search/searchRequest.js
/**
 * Shared contract for product search. Every engine (local now, Elasticsearch later)
 * receives a NORMALIZED request and returns the same response shape:
 *
 *   request  = { storeId, query, filters, sort }
 *   filters  = { categories[], minPrice, maxPrice, minRating, availability }
 *   response = { storeId, hits[], total, catalogTotal, facets: { categories[], price } }
 *
 * `storeId` is mandatory. A request without it is rejected, so cross-store
 * product search is impossible through this service.
 */

export const DEFAULT_SORT = 'relevance';

export const SORT_OPTIONS = [
  { value: 'relevance', label: 'Best match' },
  { value: 'price-asc', label: 'Price: low to high' },
  { value: 'price-desc', label: 'Price: high to low' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'newest', label: 'Newest' },
];

export const AVAILABILITY = Object.freeze({ ALL: 'all', IN_STOCK: 'in-stock' });

export const RATING_OPTIONS = [
  { value: 4.8, label: '4.8 & up' },
  { value: 4.5, label: '4.5 & up' },
  { value: 4, label: '4.0 & up' },
];

export const EMPTY_FILTERS = Object.freeze({
  categories: [],
  minPrice: null,
  maxPrice: null,
  minRating: null,
  availability: AVAILABILITY.ALL,
});

export class StoreScopeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'StoreScopeError';
  }
}

export function assertStoreScope(request) {
  if (!request || typeof request.storeId !== 'string' || request.storeId.trim() === '') {
    throw new StoreScopeError('Product search requires a storeId. Cross-store product search is not allowed.');
  }
}

const toNumberOrNull = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

export function normalizeSort(sort) {
  return SORT_OPTIONS.some((o) => o.value === sort) ? sort : DEFAULT_SORT;
}

export function normalizeFilters(filters = {}) {
  let minPrice = toNumberOrNull(filters.minPrice);
  let maxPrice = toNumberOrNull(filters.maxPrice);
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    [minPrice, maxPrice] = [maxPrice, minPrice];
  }
  const minRating = toNumberOrNull(filters.minRating);

  return {
    categories: Array.isArray(filters.categories) ? [...new Set(filters.categories.filter(Boolean))] : [],
    minPrice,
    maxPrice,
    minRating: minRating && minRating > 0 ? minRating : null,
    availability: filters.availability === AVAILABILITY.IN_STOCK ? AVAILABILITY.IN_STOCK : AVAILABILITY.ALL,
  };
}

export function normalizeSearchRequest(request) {
  assertStoreScope(request);
  return {
    storeId: request.storeId,
    query: String(request.query ?? '').trim(),
    filters: normalizeFilters(request.filters),
    sort: normalizeSort(request.sort),
  };
}