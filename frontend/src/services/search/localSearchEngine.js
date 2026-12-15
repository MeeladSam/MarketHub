// src/services/search/localSearchEngine.js
import { getProductsByStore } from '../../utils/data.js';

/**
 * In-memory engine used until Elasticsearch is connected.
 * It reads ONLY through getProductsByStore(storeId), the store-scoped selector.
 */

const FIELD_WEIGHTS = { name: 3, category: 2, description: 1 };
const WORD_SPLIT = /[^a-z0-9]+/;

const tokenize = (text) => text.toLowerCase().split(WORD_SPLIT).filter(Boolean);

/** Every token must match somewhere (AND semantics, like multi_match operator "and"). */
function scoreProduct(product, tokens) {
  if (!tokens.length) return 0;
  let total = 0;

  for (const token of tokens) {
    let tokenScore = 0;
    for (const [field, weight] of Object.entries(FIELD_WEIGHTS)) {
      const value = String(product[field] ?? '').toLowerCase();
      if (!value.includes(token)) continue;
      tokenScore += weight;
      if (value.split(WORD_SPLIT).includes(token)) tokenScore += 0.5; // whole-word bonus
    }
    if (tokenScore === 0) return 0;
    total += tokenScore;
  }
  return total;
}

/** `skip` lets us compute category facet counts without the category filter itself. */
function passesFilters(product, filters, skip) {
  if (skip !== 'categories' && filters.categories.length && !filters.categories.includes(product.category)) {
    return false;
  }
  if (filters.minPrice !== null && product.price < filters.minPrice) return false;
  if (filters.maxPrice !== null && product.price > filters.maxPrice) return false;
  if (filters.minRating !== null && product.rating < filters.minRating) return false;
  if (filters.availability === 'in-stock' && !product.inStock) return false;
  return true;
}

const SORTERS = {
  relevance: (a, b) => b.score - a.score || b.product.reviews - a.product.reviews,
  'price-asc': (a, b) => a.product.price - b.product.price || b.product.reviews - a.product.reviews,
  'price-desc': (a, b) => b.product.price - a.product.price || b.product.reviews - a.product.reviews,
  rating: (a, b) => b.product.rating - a.product.rating || b.product.reviews - a.product.reviews,
  newest: (a, b) => new Date(b.product.createdAt) - new Date(a.product.createdAt),
};

export function searchLocal({ storeId, query, filters, sort }) {
  const catalog = getProductsByStore(storeId);
  const tokens = tokenize(query);

  const queryMatches = catalog
    .map((product) => ({ product, score: scoreProduct(product, tokens) }))
    .filter(({ score }) => tokens.length === 0 || score > 0);

  // Disjunctive facets: category counts ignore the category filter so users can add more.
  const facetBase = queryMatches.filter(({ product }) => passesFilters(product, filters, 'categories'));
  const counts = new Map();
  facetBase.forEach(({ product }) => counts.set(product.category, (counts.get(product.category) ?? 0) + 1));

  const categoryFacet = [...new Set(catalog.map((p) => p.category))]
    .sort((a, b) => a.localeCompare(b))
    .map((value) => ({ value, count: counts.get(value) ?? 0 }));

  const hits = facetBase
    .filter(({ product }) => !filters.categories.length || filters.categories.includes(product.category))
    .sort(SORTERS[sort] ?? SORTERS.relevance)
    .map(({ product }) => product);

  const prices = catalog.map((p) => p.price);

  return {
    storeId,
    hits,
    total: hits.length,
    catalogTotal: catalog.length,
    facets: {
      categories: categoryFacet,
      price: prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : { min: 0, max: 0 },
    },
  };
}

/** "More like this" within one store: same category first, then in-stock, then rating. */
export function findRelatedLocal({ storeId, productId, limit = 4 }) {
  const catalog = getProductsByStore(storeId);
  const current = catalog.find((p) => p.id === productId);
  if (!current) return [];

  return catalog
    .filter((p) => p.id !== productId)
    .map((product) => ({
      product,
      score:
        (product.category === current.category ? 100 : 0) +
        (product.inStock ? 10 : 0) +
        product.rating +
        Math.min(product.reviews, 1000) / 10000,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ product }) => product);
}