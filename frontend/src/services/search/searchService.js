// src/services/search/searchService.js
import { assertStoreScope, normalizeSearchRequest } from './searchRequest.js';
import { searchLocal, findRelatedLocal } from './localSearchEngine.js';
// Future:
// import { buildProductSearchRequest, parseProductSearchResponse } from './elasticQueryBuilder.js';

/**
 * Public search API used by hooks and components.
 * Components never import an engine directly; they call these functions.
 *
 * Engine contract: (normalizedRequest) => Promise<response>.
 * To adopt Elasticsearch, add an adapter that POSTs buildProductSearchRequest(request)
 * to your backend, parses it with parseProductSearchResponse, then switch ACTIVE_ENGINE.
 */
const engines = {
  local: async (request) => searchLocal(request),
  // elasticsearch: async (request) => {
  //   const res = await fetch('/api/search/products', {
  //     method: 'POST',
  //     headers: { 'Content-Type': 'application/json' },
  //     body: JSON.stringify(buildProductSearchRequest(request)),
  //   });
  //   return parseProductSearchResponse(await res.json(), request.storeId);
  // },
};

const ACTIVE_ENGINE = 'local';

export async function searchStoreProducts(request) {
  const normalized = normalizeSearchRequest(request); // throws StoreScopeError without storeId
  const response = await engines[ACTIVE_ENGINE](normalized);

  // Defense in depth: even if an engine misbehaves, other stores' products are dropped.
  const hits = response.hits.filter((product) => product.storeId === normalized.storeId);
  const dropped = response.hits.length - hits.length;

  return { ...response, storeId: normalized.storeId, hits, total: Math.max(0, response.total - dropped) };
}

export async function getRelatedProducts({ storeId, productId, limit = 4 }) {
  assertStoreScope({ storeId });
  const related = findRelatedLocal({ storeId, productId, limit });
  return related.filter((product) => product.storeId === storeId);
}