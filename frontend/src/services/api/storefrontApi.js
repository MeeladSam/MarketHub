import { apiGet } from './httpClient.js';
import { adaptProduct, adaptStore } from './adapters.js';

/**
 * The only module that knows the storefront endpoints. Components and hooks use these functions.
 * Ids passed in come from earlier API responses (never from free user input), and the server
 * re-validates every id and enforces tenant/store scope itself.
 */

const pageMeta = (data) => ({
  page: data.page,
  limit: data.limit,
  total: data.total,
  totalPages: data.totalPages,
});


export async function fetchMarketplaceStats(signal) {
  return apiGet('/api/catalog/stats', { signal });
}


export async function fetchStores({ q = '', page = 1, limit = 12 } = {}, signal) {
  const data = await apiGet('/api/catalog/stores', { params: { q, page, limit }, signal });
  return { ...pageMeta(data), items: data.items.map(adaptStore) };
}

export async function fetchStoreBySlug(slug, signal) {
  const data = await apiGet(`/api/catalog/stores/${encodeURIComponent(slug)}`, { signal });
  return adaptStore(data);
}

export async function fetchStoreProducts(store, { page = 1, limit = 12 } = {}, signal) {
  const data = await apiGet(`/api/catalog/stores/${encodeURIComponent(store.id)}/products`, {
    params: { page, limit },
    signal,
  });
  return { ...pageMeta(data), items: data.items.map((item) => adaptProduct(item, store.slug)) };
}

export async function fetchProduct(productId, signal) {
  const data = await apiGet(`/api/catalog/products/${encodeURIComponent(productId)}`, { signal });
  return adaptProduct(data, data.store?.slug ?? null);
}

export async function fetchRelatedProducts(product, signal) {
  const data = await apiGet(`/api/catalog/products/${encodeURIComponent(product.id)}/related`, { signal });
  return data.items.map((item) => adaptProduct(item, product.storeSlug));
}
