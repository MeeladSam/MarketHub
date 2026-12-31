import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { useSearchParams } from 'react-router-dom';

import { searchStoreProducts } from '../services/search/searchService.js';

import {
  AVAILABILITY,
  DEFAULT_SORT,
  normalizeFilters,
  normalizeSort,
} from '../services/search/searchRequest.js';

import { formatMoney } from '../utils/format.js';

const PAGE_SIZE = 12;

function parsePage(value) {
  const page = Number(value);

  return Number.isInteger(page) && page > 0 && page <= 1000000
    ? page
    : 1;
}

/** Read search and filter state from URL parameters. */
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

  if (query.trim()) {
    params.set('q', query.trim());
  }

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

function priceLabel({ minPrice, maxPrice }, currency) {
  const formatPrice = value => formatMoney(value, currency);
  if (minPrice !== null && maxPrice !== null) {
    return `${formatPrice(minPrice)} – ${formatPrice(maxPrice)}`;
  }

  if (minPrice !== null) {
    return `${formatPrice(minPrice)} & up`;
  }

  return `Up to ${formatPrice(maxPrice)}`;
}

export default function useProductSearch(storeId, storeSlug, currency) {
  const [attempt, setAttempt] = useState(0);
  const [params, setParams] = useSearchParams();
  const urlKey = params.toString();

  const state = useMemo(
    () => readParams(new URLSearchParams(urlKey)),
    [urlKey]
  );

  const { query, filters, sort, page } = state;

  // A unique key for the exact search request.
  const requestKey = useMemo(
    () =>
      JSON.stringify([
        storeId,
        storeSlug,
        query,
        filters,
        sort,
        page,
      ]),
    [storeId, storeSlug, query, filters, sort, page]
  );

  // Store results and errors together with their request key.
  const [searchState, setSearchState] = useState({
    requestKey: null,
    results: null,
    error: null,
  });

  // Fetch results and cancel outdated requests.
  useEffect(() => {
    const controller = new AbortController();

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
        if (controller.signal.aborted) {
          return;
        }

        setSearchState({
          requestKey,
          results: response,
          error: null,
        });
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          err.name === 'AbortError'
        ) {
          return;
        }

        setSearchState({
          requestKey,
          results: null,
          error: err,
        });
      });

    return () => {
      controller.abort();
    };
  }, [
    storeId,
    storeSlug,
    query,
    filters,
    sort,
    page,
    requestKey,
    attempt,
  ]);

  // Only expose results belonging to the current request.
  const isCurrentRequest =
    searchState.requestKey === requestKey;

  const currentResults = isCurrentRequest
    ? searchState.results
    : null;

  // Additional protection: verify that results belong to the current store.
  const results =
    currentResults &&
    String(currentResults.storeId) === String(storeId)
      ? currentResults
      : null;

  const loading = !isCurrentRequest;

  const error = isCurrentRequest
    ? searchState.error
    : null;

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
    (value) =>
      commit(
        {
          query: value,
          page: 1,
        },
        { replace: true }
      ),
    [commit]
  );

  const setSort = useCallback(
    (value) =>
      commit({
        sort: normalizeSort(value),
        page: 1,
      }),
    [commit]
  );

  const setFilters = useCallback(
    (patch) =>
      commit({
        filters: normalizeFilters({
          ...filters,
          ...patch,
        }),
        page: 1,
      }),
    [commit, filters]
  );

  const toggleCategory = useCallback(
    (category) => {
      const alreadySelected =
        filters.categories.includes(category);

      setFilters({
        categories: alreadySelected
          ? filters.categories.filter(
              (item) => item !== category
            )
          : [...filters.categories, category],
      });
    },
    [filters.categories, setFilters]
  );

  const setPage = useCallback(
    (nextPage) => {
      commit({
        page: parsePage(nextPage),
      });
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

    if (
      filters.minPrice !== null ||
      filters.maxPrice !== null
    ) {
      items.push({
        key: 'price',
        label: priceLabel(filters, currency),
      });
    }

    if (filters.availability === AVAILABILITY.IN_STOCK) {
      items.push({
        key: 'availability',
        label: 'In stock',
      });
    }

    return items;
  }, [query, filters, currency]);

  const removeFilter = useCallback(
    (item) => {
      switch (item.key) {
        case 'query':
          return commit({
            query: '',
            page: 1,
          });

        case 'category':
          return toggleCategory(item.value);

        case 'price':
          return setFilters({
            minPrice: null,
            maxPrice: null,
          });

        case 'availability':
          return setFilters({
            availability: AVAILABILITY.ALL,
          });

        default:
          return undefined;
      }
    },
    [commit, toggleCategory, setFilters]
  );

  return {
    query,
    filters,
    sort,
    page,
    results,
    loading,
    error,
    activeFilters,
    hasActiveFilters: activeFilters.length > 0,
    retry: () => setAttempt(value => value + 1),
    setQuery,
    setSort,
    setFilters,
    setPage,
    toggleCategory,
    removeFilter,
    clearAll,
  };
}
