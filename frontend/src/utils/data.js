// src/utils/data.js
import { stores } from '../data/stores.js';
import { products } from '../data/products.js';

/**
 * Placeholder photo helper (deterministic per seed).
 * NOTE: declared as a function (not a const arrow) on purpose. data/stores.js and
 * data/products.js import it while this module is still being evaluated (circular import),
 * and function declarations are hoisted, whereas a `const` would throw a ReferenceError.
 */
export function img(seed, w = 600, h = 600) {
  return `https://picsum.photos/seed/${seed}/${w}/${h}`;
}

export const formatPrice = (n) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

/* ---------- Store-scoped selectors ---------- */

export const getStoreBySlug = (slug) => stores.find((s) => s.slug === slug && s.status === 'active');
export const getStoreById = (id) => stores.find((s) => s.id === id);

/**
 * STORE-LEVEL DATA SEPARATION:
 * Storefront pages must only ever read products through this function
 * (or through helpers built on it).
 */
export const getProductsByStore = (storeId) => products.filter((p) => p.storeId === storeId);

export const getProductCount = (storeId) => getProductsByStore(storeId).length;

/** A product is only returned when it belongs to the given store. */
export const getStoreProduct = (storeId, productId) =>
  getProductsByStore(storeId).find((p) => p.id === productId);

/** Canonical URL of a product page, always under its owning store. */
export const getProductPath = (product) => {
  const store = getStoreById(product.storeId);
  return store ? `/store/${store.slug}/product/${product.id}` : '/stores';
};

/* ---------- Marketplace (cross-store) selectors ---------- */

export const getActiveStores = () => stores.filter((s) => s.status === 'active');

export const getFeaturedStores = (limit = 3) =>
  [...getActiveStores()].sort((a, b) => b.rating - a.rating).slice(0, limit);

export const getTrendingProducts = (limit = 8) =>
  [...products]
    .filter((p) => p.inStock)
    .sort((a, b) => b.reviews - a.reviews)
    .slice(0, limit);

const matches = (text, q) => text.toLowerCase().includes(q.toLowerCase().trim());

export function searchStores({ q = '', category = 'all', sort = 'featured' } = {}) {
  let list = getActiveStores().filter((s) => {
    const inCategory = category === 'all' || s.category === category;
    if (!inCategory) return false;
    if (!q.trim()) return true;
    const storeHit = matches(`${s.name} ${s.tagline} ${s.description}`, q);
    const productHit = getProductsByStore(s.id).some((p) => matches(p.name, q));
    return storeHit || productHit;
  });

  const sorters = {
    featured: (a, b) => b.rating * Math.log(b.reviews) - a.rating * Math.log(a.reviews),
    rating: (a, b) => b.rating - a.rating,
    newest: (a, b) => b.since - a.since,
    name: (a, b) => a.name.localeCompare(b.name),
  };
  return list.sort(sorters[sort] || sorters.featured);
}

/** Marketplace-level product search (used by the Stores page). Not for storefront use. */
export function searchProducts(q = '', category = 'all') {
  if (!q.trim()) return [];
  const activeIds = new Set(getActiveStores().map((s) => s.id));
  return products.filter((p) => {
    if (!activeIds.has(p.storeId)) return false;
    const store = getStoreById(p.storeId);
    const inCategory = category === 'all' || store.category === category;
    return inCategory && matches(p.name, q);
  });
}

export const getCategoryName = (id, categories) => categories.find((c) => c.id === id)?.name ?? id;