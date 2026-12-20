'use strict';

const client = require('../config/elasticsearch');

const { INDEX_NAME: INDEX } = require('../features/elasticsearch-sync/product.mapping');

async function searchProducts({
  storeId,
  tenantId,
  currency,
  q,
  categories = [],
  minPrice,
  maxPrice,
  available,
  sortBy = 'relevance',
  sortOrder = 'asc',
  page = 1,
  limit = 20
}) {
  // Trusted store scope: always resolved by the backend from MySQL.
  const storeFilters = [
    { term: { store_id: storeId } },
    { term: { tenant_id: tenantId } },
    { term: { is_active: true } }
  ];

  // Filters that apply to hits and category facets.
  // Category is intentionally excluded here.
  const facetFilters = [...storeFilters];

  if (minPrice !== undefined || maxPrice !== undefined) {
    const priceRange = {};

    if (minPrice !== undefined) priceRange.gte = minPrice;
    if (maxPrice !== undefined) priceRange.lte = maxPrice;

    facetFilters.push({ range: { price: priceRange } });
  }

  if (available === true) {
    facetFilters.push({ range: { stock_qty: { gt: 0 } } });
  } else if (available === false) {
    facetFilters.push({ range: { stock_qty: { lte: 0 } } });
  }

  const must = [];

  if (q) {
    must.push({
      bool: {
        should: [
          { match: { title: { query: q, boost: 2 } } },
          { term: { sku: { value: q, boost: 3 } } },
          { prefix: { sku: { value: q } } }
        ],
        minimum_should_match: 1
      }
    });
  }

  // Category selection applies to hits, but not to category aggregations.
  const postFilter = categories.length
    ? { terms: { category: categories } }
    : undefined;

  const sortFields = {
    price: 'price',
    newest: 'created_at',
    title: 'title.keyword'
  };

  let sort;

  if (sortBy === 'relevance' && q) {
    sort = [
      { _score: 'desc' },
      { created_at: 'desc' },
      { id: 'asc' }
    ];
  } else if (sortBy === 'relevance') {
    sort = [
      { created_at: 'desc' },
      { id: 'asc' }
    ];
  } else {
    sort = [
      { [sortFields[sortBy]]: sortOrder },
      { id: 'asc' }
    ];
  }


  const response = await client.search({
    index: INDEX,
    from: (page - 1) * limit,
    size: limit,
    track_total_hits: true,

    query: {
      bool: {
        filter: facetFilters,
        must
      }
    },

    ...(postFilter ? { post_filter: postFilter } : {}),

    sort,

    aggs: {
      // Disjunctive category facets:
      // respect query, price and availability, but ignore selected categories.
      categories: {
        terms: {
          field: 'category',
          size: 100,
          order: { _key: 'asc' }
        }
      },

      // Full store catalog, independent of search and selected filters.
      catalog: {
        global: {},
        aggs: {
          storeCatalog: {
            filter: {
              bool: {
                filter: storeFilters
              }
            },
            aggs: {
              priceStats: {
                stats: {
                  field: 'price'
                }
              }
            }
          }
        }
      }
    }
  });



  const total = typeof response.hits.total === 'number'
    ? response.hits.total
    : response.hits.total.value;

  const catalogAggregation = response.aggregations.catalog.storeCatalog;
  const priceStats = catalogAggregation.priceStats;

  // Convert Elasticsearch snake_case fields to the product shape
  // expected by the storefront components.
  const hits = response.hits.hits.map(({ _source: product }) => ({
    id: String(product.id),
    storeId: String(product.store_id),
    sku: product.sku ?? null,
    name: product.title,
    category: product.category ?? null,
    price: Number(product.price),
    currency: currency ?? null,
    stock: Number(product.stock_qty ?? 0),
    inStock: Number(product.stock_qty ?? 0) > 0,
    createdAt: product.created_at ?? null,
    description: null,
    image: null,
    images: [],
    rating: null,
    reviews: null,
    compareAt: null,
    badge: null
  }));

  return {
    hits,
    total,
    catalogTotal: catalogAggregation.doc_count,
    page,
    limit,
    facets: {
      categories: response.aggregations.categories.buckets.map((bucket) => ({
        value: bucket.key,
        count: bucket.doc_count
      })),
      price: {
        min: priceStats.min ?? 0,
        max: priceStats.max ?? 0
      }
    }
  };
}

module.exports = { searchProducts };
