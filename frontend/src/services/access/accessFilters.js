// src/services/access/accessFilters.js
import { ACCESS_STATUS } from './accessTypes.js';

/**
 * Pure, synchronous search/filter helpers for the admin lists.
 * When datasets grow, replace these with server-side query params.
 */

export const COVERAGE = Object.freeze({
  ALL: 'all',
  WITH: 'with',
  WITHOUT: 'without',
});

// `showRevoked` is a view option: it is kept when filters are cleared.
export const EMPTY_STORE_FILTERS = Object.freeze({
  q: '',
  coverage: COVERAGE.ALL,
  showRevoked: false,
});

export const EMPTY_MERCHANT_FILTERS = Object.freeze({
  q: '',
  status: 'all',
  coverage: COVERAGE.ALL,
  showRevoked: false,
});

export const hasActiveStoreFilters = (f) =>
  Boolean(f.q.trim()) || f.coverage !== COVERAGE.ALL;

export const hasActiveMerchantFilters = (f) =>
  Boolean(f.q.trim()) ||
  f.status !== 'all' ||
  f.coverage !== COVERAGE.ALL;

const normalize = (value) => String(value ?? '').toLowerCase().trim();
const tokensOf = (query) => normalize(query).split(/\s+/).filter(Boolean);

const matchesAll = (tokens, ...fields) => {
  const haystack = normalize(fields.join(' '));
  return tokens.every((token) => haystack.includes(token));
};

const isActive = (grant) => grant.status === ACCESS_STATUS.ACTIVE;

/**
 * items: output of getStoreAccess(). Returns [{ store, grants, activeCount }].
 * Coverage uses the store's ACTIVE assignments.
 * A search that matches the store keeps all its visible grants; otherwise
 * only the grants whose merchant matches are kept.
 */
export function filterStoreAccess(items, filters) {
  const tokens = tokensOf(filters.q);

  return items.reduce((result, item) => {
    const { store } = item;
    const activeCount = item.grants.filter(isActive).length;

    if (filters.coverage === COVERAGE.WITH && activeCount === 0) return result;
    if (filters.coverage === COVERAGE.WITHOUT && activeCount > 0) return result;

    let grants = filters.showRevoked
      ? item.grants
      : item.grants.filter(isActive);

    if (tokens.length) {
      const storeHit = matchesAll(
        tokens,
        store.name,
        store.slug,
        store.location
      );

      if (!storeHit) {
        grants = grants.filter((grant) =>
          matchesAll(
            tokens,
            grant.merchant.name,
            grant.merchant.email,
            grant.merchant.company
          )
        );

        if (grants.length === 0) return result;
      }
    }

    result.push({ ...item, grants, activeCount });
    return result;
  }, []);
}

/** items: output of getMerchantAccess(). Returns [{ merchant, grants, activeCount }]. */
export function filterMerchantAccess(items, filters) {
  const tokens = tokensOf(filters.q);

  return items.reduce((result, item) => {
    const { merchant } = item;
    const activeCount = item.grants.filter(isActive).length;

    if (filters.status !== 'all' && merchant.status !== filters.status) return result;
    if (filters.coverage === COVERAGE.WITH && activeCount === 0) return result;
    if (filters.coverage === COVERAGE.WITHOUT && activeCount > 0) return result;

    let grants = filters.showRevoked
      ? item.grants
      : item.grants.filter(isActive);

    if (tokens.length) {
      const merchantHit = matchesAll(
        tokens,
        merchant.name,
        merchant.email,
        merchant.company
      );

      if (!merchantHit) {
        grants = grants.filter((grant) =>
          matchesAll(tokens, grant.store.name, grant.store.slug)
        );

        if (grants.length === 0) return result;
      }
    }

    result.push({ ...item, grants, activeCount });
    return result;
  }, []);
}
