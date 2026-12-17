// src/services/search/elasticQueryBuilder.js
import { normalizeSearchRequest } from './searchRequest.js';

/**
 * NOT USED YET. Translates a search request into an Elasticsearch request body
 * so the future backend can swap engines without touching the UI.
 *
 * Assumed index mapping ("products"):
 *   storeId: keyword | name: text | description: text | category: keyword
 *   price: scaled_float | rating: float | reviews: integer
 *   inStock: boolean | createdAt: date
 *
 * SECURITY: the storeId term lives in `bool.filter`, so it can never be bypassed
 * by user input. In production, derive storeId on the server from the tenant
 * context and never let the browser query Elasticsearch directly.
 */

export const PRODUCTS_INDEX = 'products';

const SORTS = {
  relevance: ['_score', { reviews: 'desc' }],
  'price-asc': [{ price: 'asc' }, { reviews: 'desc' }],
  'price-desc': [{ price: 'desc' }, { reviews: 'desc' }],
  rating: [{ rating: 'desc' }, { reviews: 'desc' }],
  newest: [{ createdAt: 'desc' }],
};

export function buildProductSearchRequest(rawRequest) {
  const { storeId, query, filters, sort } = normalizeSearchRequest(rawRequest);

  const filter = [{ term: { storeId } }];

  if (filters.minPrice !== null || filters.maxPrice !== null) {
    const range = {};
    if (filters.minPrice !== null) range.gte = filters.minPrice;
    if (filters.maxPrice !== null) range.lte = filters.maxPrice;
    filter.push({ range: { price: range } });
  }
  if (filters.minRating !== null) filter.push({ range: { rating: { gte: filters.minRating } } });
  if (filters.availability === 'in-stock') filter.push({ term: { inStock: true } });

  const must = query
    ? [
        {
          multi_match: {
            query,
            fields: ['name^3', 'category^2', 'description'],
            type: 'best_fields',
            operator: 'and',
            fuzziness: 'AUTO',
          },
        },
      ]
    : [{ match_all: {} }];

  const body = {
    size: 100,
    track_total_hits: true,
    query: { bool: { must, filter } },
    sort: SORTS[sort],
    aggs: {
      // Counts respect query + other filters, but not the category selection (post_filter below).
      categories: { terms: { field: 'category', size: 50 } },
      // Whole-store facts, independent of the current search, still limited to this store.
      store_scope: {
        global: {},
        aggs: {
          store_only: {
            filter: { term: { storeId } },
            aggs: {
              min_price: { min: { field: 'price' } },
              max_price: { max: { field: 'price' } },
              categories: { terms: { field: 'category', size: 50 } },
            },
          },
        },
      },
    },
  };

  if (filters.categories.length) body.post_filter = { terms: { category: filters.categories } };

  return { index: PRODUCTS_INDEX, body };
}

/** Maps an Elasticsearch response back to the shared response shape. */
export function parseProductSearchResponse(response, storeId) {
  const hits = response.hits.hits.map((h) => ({ ...h._source, id: h._source.id ?? h._id }));
  const total = typeof response.hits.total === 'number' ? response.hits.total : response.hits.total.value;

  const counts = new Map(
    (response.aggregations?.categories?.buckets ?? []).map((b) => [b.key, b.doc_count])
  );
  const scope = response.aggregations?.store_scope?.store_only;
  const categories = (scope?.categories?.buckets ?? [])
    .map((b) => ({ value: b.key, count: counts.get(b.key) ?? 0 }))
    .sort((a, b) => a.value.localeCompare(b.value));

  return {
    storeId,
    hits,
    total,
    catalogTotal: scope?.doc_count ?? hits.length,
    facets: {
      categories,
      price: { min: scope?.min_price?.value ?? 0, max: scope?.max_price?.value ?? 0 },
    },
  };
}