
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

const PAGE_SIZE = 12;

function parsePage(value) {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 && page <= 1000000 ? page : 1;
}

/** URL <-> state. Search and filters remain shareable through the URL. */
function readParams(params) {
  return {
    query: params.get('q') ?? '',
    filters: normalizeFilters({
      categories: params.getAll('category'),
      minPrice: params.get('minPrice'),
      maxPrice: params.get('maxPrice'),
      availability: params.get('availability'),
    }),
    sort: normalizeSort(params.get('sort')),
    page: parsePage(params.get('page')),
  };
}

function writeParams({ query, filters, sort, page }) {
  const params = new URLSearchParams();

  if (query.trim()) params.set('q', query.trim());

  filters.categories.forEach((category) => {
    params.append('category', category);
  });

  if (filters.minPrice !== null) {
    params.set('minPrice', String(filters.minPrice));
  }

  if (filters.maxPrice !== null) {
    params.set('maxPrice', String(filters.maxPrice));
  }

  if (filters.availability === AVAILABILITY.IN_STOCK) {
    params.set('availability', AVAILABILITY.IN_STOCK);
  }

  if (sort !== DEFAULT_SORT) {
    params.set('sort', sort);
  }

  if (page > 1) {
    params.set('page', String(page));
  }

  return params;
}

function priceLabel({ minPrice, maxPrice }) {
  if (minPrice !== null && maxPrice !== null) {
    return `${formatPrice(minPrice)} – ${formatPrice(maxPrice)}`;
  }

  if (minPrice !== null) {
    return `${formatPrice(minPrice)} & up`;
  }

  return `Up to ${formatPrice(maxPrice)}`;
}

export default function useProductSearch(storeId, storeSlug = null) {
  const [params, setParams] = useSearchParams();
  const key = params.toString();

  const state = useMemo(
    () => readParams(new URLSearchParams(key)),
    [key]
  );

  const { query, filters, sort, page } = state;

  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Fetch search results and cancel outdated requests.
  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setError(null);

    searchStoreProducts(
      {
        storeId,
        storeSlug,
        query,
        filters,
        sort,
        page,
        limit: PAGE_SIZE,
      },
      controller.signal
    )
      .then((response) => {
        setResults(response);
        setLoading(false);
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;

        setError(err);
        setLoading(false);
      });

    return () => controller.abort();
  }, [storeId, storeSlug, state]);

  const commit = useCallback(
    (patch, { replace = false } = {}) => {
      setParams(
        writeParams({
          query,
          filters,
          sort,
          page,
          ...patch,
        }),
        { replace }
      );
    },
    [query, filters, sort, page, setParams]
  );

  const setQuery = useCallback(
    (value) => commit({ query: value, page: 1 }, { replace: true }),
    [commit]
  );

  const setSort = useCallback(
    (value) => commit({ sort: normalizeSort(value), page: 1 }),
    [commit]
  );

  const setFilters = useCallback(
    (patch) =>
      commit({
        filters: normalizeFilters({ ...filters, ...patch }),
        page: 1,
      }),
    [commit, filters]
  );

  const toggleCategory = useCallback(
    (category) => {
      const alreadySelected = filters.categories.includes(category);

      setFilters({
        categories: alreadySelected
          ? filters.categories.filter((item) => item !== category)
          : [...filters.categories, category],
      });
    },
    [filters.categories, setFilters]
  );

  const setPage = useCallback(
    (nextPage) => {
      commit({ page: parsePage(nextPage) });
    },
    [commit]
  );

  const clearAll = useCallback(
    () =>
      commit({
        query: '',
        filters: normalizeFilters({}),
        page: 1,
      }),
    [commit]
  );

  const activeFilters = useMemo(() => {
    const items = [];

    if (query.trim()) {
      items.push({
        key: 'query',
        label: `Search: "${query.trim()}"`,
      });
    }

    filters.categories.forEach((category) => {
      items.push({
        key: 'category',
        value: category,
        label: category,
      });
    });

    if (filters.minPrice !== null || filters.maxPrice !== null) {
      items.push({
        key: 'price',
        label: priceLabel(filters),
      });
    }

    if (filters.availability === AVAILABILITY.IN_STOCK) {
      items.push({
        key: 'availability',
        label: 'In stock',
      });
    }

    return items;
  }, [query, filters]);

  const removeFilter = useCallback(
    (item) => {
      switch (item.key) {
        case 'query':
          return commit({ query: '', page: 1 });

        case 'category':
          return toggleCategory(item.value);

        case 'price':
          return setFilters({ minPrice: null, maxPrice: null });

        case 'availability':
          return setFilters({ availability: AVAILABILITY.ALL });

        default:
          return undefined;
      }
    },
    [commit, toggleCategory, setFilters]
  );

  // Never expose results belonging to another store.
  const visibleResults =
    results && String(results.storeId) === String(storeId)
      ? results
      : null;

  return {
    query,
    filters,
    sort,
    page,
    results: visibleResults,
    loading,
    error,
    activeFilters,
    hasActiveFilters: activeFilters.length > 0,
    setQuery,
    setSort,
    setFilters,
    setPage,
    toggleCategory,
    removeFilter,
    clearAll,
  };
}
