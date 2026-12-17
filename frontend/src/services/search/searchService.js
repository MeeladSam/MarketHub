
import { apiGet } from '../api/httpClient.js';
import { adaptProduct } from '../api/adapters.js';
import { assertStoreScope, normalizeSearchRequest } from './searchRequest.js';
import { findRelatedLocal } from './localSearchEngine.js';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 12;

function normalizePagination(page, limit) {
  const normalizedPage = Number(page ?? DEFAULT_PAGE);
  const normalizedLimit = Number(limit ?? DEFAULT_LIMIT);

  if (!Number.isInteger(normalizedPage) || normalizedPage < 1) {
    throw new Error('Page must be a positive integer.');
  }

  if (
    !Number.isInteger(normalizedLimit) ||
    normalizedLimit < 1 ||
    normalizedLimit > 100
  ) {
    throw new Error('Limit must be between 1 and 100.');
  }

  return { page: normalizedPage, limit: normalizedLimit };
}

export async function searchStoreProducts(request, signal) {
  assertStoreScope(request);

  const normalized = normalizeSearchRequest(request);
  const { page, limit } = normalizePagination(request.page, request.limit);

  const params = new URLSearchParams();

  if (normalized.query) {
    params.set('q', normalized.query);
  }

  normalized.filters.categories.forEach((category) => {
    params.append('category', category);
  });

  if (normalized.filters.minPrice !== null) {
    params.set('minPrice', String(normalized.filters.minPrice));
  }

  if (normalized.filters.maxPrice !== null) {
    params.set('maxPrice', String(normalized.filters.maxPrice));
  }

  if (normalized.filters.availability === 'in-stock') {
    params.set('available', 'true');
  }

  switch (normalized.sort) {
    case 'price-asc':
      params.set('sortBy', 'price');
      params.set('sortOrder', 'asc');
      break;

    case 'price-desc':
      params.set('sortBy', 'price');
      params.set('sortOrder', 'desc');
      break;

    case 'newest':
      params.set('sortBy', 'newest');
      break;

    default:
      params.set('sortBy', 'relevance');
      break;
  }

  params.set('page', String(page));
  params.set('limit', String(limit));

  const data = await apiGet(
    `/api/stores/${encodeURIComponent(normalized.storeId)}/products/search?${params.toString()}`,
    { signal }
  );

  if (!Array.isArray(data.hits)) {
    throw new Error('The search API returned an invalid products list.');
  }

  // Defense in depth: only expose products belonging to the requested store.
  const hits = data.hits
    .filter((product) => String(product.storeId) === normalized.storeId)
    .map((product) => adaptProduct(product, request.storeSlug ?? null));

  return {
    storeId: normalized.storeId,
    hits,
    total: Number(data.total) || 0,
    catalogTotal: Number(data.catalogTotal) || 0,
    page: Number(data.page) || page,
    limit: Number(data.limit) || limit,
    facets: data.facets ?? {
      categories: [],
      price: { min: 0, max: 0 },
    },
  };
}

export async function getRelatedProducts({ storeId, productId, limit = 4 }) {
  assertStoreScope({ storeId });

  const related = findRelatedLocal({ storeId, productId, limit });

  return related.filter((product) => String(product.storeId) === storeId);
}
