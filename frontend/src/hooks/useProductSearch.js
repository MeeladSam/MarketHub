// src/hooks/useProductSearch.js
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { searchStoreProducts } from '../services/search/searchService.js';
import {
  AVAILABILITY,
  DEFAULT_SORT,
  normalizeFilters,
  normalizeSort,
} from '../services/search/searchRequest.js';
import { formatPrice } from '../utils/data.js';

/** URL <-> state. Filters live in the query string so results are shareable. */
function readParams(params) {
  return {
    query: params.get('q') ?? '',
    filters: normalizeFilters({
      categories: params.getAll('category'),
      minPrice: params.get('minPrice'),
      maxPrice: params.get('maxPrice'),
      minRating: params.get('rating'),
      availability: params.get('availability'),
    }),
    sort: normalizeSort(params.get('sort')),
  };
}

function writeParams({ query, filters, sort }) {
  const p = new URLSearchParams();
  if (query.trim()) p.set('q', query.trim());
  filters.categories.forEach((c) => p.append('category', c));
  if (filters.minPrice !== null) p.set('minPrice', String(filters.minPrice));
  if (filters.maxPrice !== null) p.set('maxPrice', String(filters.maxPrice));
  if (filters.minRating !== null) p.set('rating', String(filters.minRating));
  if (filters.availability === AVAILABILITY.IN_STOCK) p.set('availability', AVAILABILITY.IN_STOCK);
  if (sort !== DEFAULT_SORT) p.set('sort', sort);
  return p;
}

function priceLabel({ minPrice, maxPrice }) {
  if (minPrice !== null && maxPrice !== null) return `${formatPrice(minPrice)} – ${formatPrice(maxPrice)}`;
  if (minPrice !== null) return `${formatPrice(minPrice)} & up`;
  return `Up to ${formatPrice(maxPrice)}`;
}

export default function useProductSearch(storeId) {
  const [params, setParams] = useSearchParams();
  const key = params.toString();
  const state = useMemo(() => readParams(new URLSearchParams(key)), [key]);
  const { query, filters, sort } = state;

  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    searchStoreProducts({ storeId, query: state.query, filters: state.filters, sort: state.sort })
      .then((res) => {
        if (cancelled) return;
        setResults(res);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [storeId, state]);

  const commit = useCallback(
    (patch, { replace = false } = {}) => {
      setParams(writeParams({ query, filters, sort, ...patch }), { replace });
    },
    [query, filters, sort, setParams]
  );

  const setQuery = useCallback((q) => commit({ query: q }, { replace: true }), [commit]);
  const setSort = useCallback((s) => commit({ sort: normalizeSort(s) }), [commit]);
  const setFilters = useCallback(
    (patch) => commit({ filters: normalizeFilters({ ...filters, ...patch }) }),
    [commit, filters]
  );

  const toggleCategory = useCallback(
    (category) => {
      const has = filters.categories.includes(category);
      setFilters({
        categories: has ? filters.categories.filter((c) => c !== category) : [...filters.categories, category],
      });
    },
    [filters.categories, setFilters]
  );

  const clearAll = useCallback(
    () => commit({ query: '', filters: normalizeFilters({}) }),
    [commit]
  );

  const activeFilters = useMemo(() => {
    const items = [];
    if (query.trim()) items.push({ key: 'query', label: `Search: “${query.trim()}”` });
    filters.categories.forEach((c) => items.push({ key: 'category', value: c, label: c }));
    if (filters.minPrice !== null || filters.maxPrice !== null) {
      items.push({ key: 'price', label: priceLabel(filters) });
    }
    if (filters.minRating !== null) items.push({ key: 'rating', label: `${filters.minRating.toFixed(1)}★ & up` });
    if (filters.availability === AVAILABILITY.IN_STOCK) items.push({ key: 'availability', label: 'In stock' });
    return items;
  }, [query, filters]);

  const removeFilter = useCallback(
    (item) => {
      switch (item.key) {
        case 'query':
          return commit({ query: '' });
        case 'category':
          return toggleCategory(item.value);
        case 'price':
          return setFilters({ minPrice: null, maxPrice: null });
        case 'rating':
          return setFilters({ minRating: null });
        case 'availability':
          return setFilters({ availability: AVAILABILITY.ALL });
        default:
          return undefined;
      }
    },
    [commit, toggleCategory, setFilters]
  );

  // Never expose results that belong to a different store than the one requested.
  const visibleResults = results && results.storeId === storeId ? results : null;

  return {
    query,
    filters,
    sort,
    results: visibleResults,
    loading,
    error,
    activeFilters,
    hasActiveFilters: activeFilters.length > 0,
    setQuery,
    setSort,
    setFilters,
    toggleCategory,
    removeFilter,
    clearAll,
  };
}