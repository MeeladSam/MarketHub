
import { useState } from 'react';

import ProductCard from '../common/ProductCard.jsx';
import EmptyState from '../common/EmptyState.jsx';
import LoadingState from '../common/LoadingState.jsx';
import ErrorState from '../common/ErrorState.jsx';
import Pagination from '../common/Pagination.jsx';

import ProductFilters from '../search/ProductFilters.jsx';
import ProductSearchToolbar from '../search/ProductSearchToolbar.jsx';
import ActiveFilters from '../search/ActiveFilters.jsx';

import useProductSearch from '../../hooks/useProductSearch.js';

export default function StoreProducts({ store }) {
  const [filtersOpen, setFiltersOpen] = useState(false);

  const {
    query,
    filters,
    sort,
    page,
    results,
    loading,
    error,
    activeFilters,
    hasActiveFilters,
    setQuery,
    setSort,
    setFilters,
    setPage,
    toggleCategory,
    removeFilter,
    clearAll,
  } = useProductSearch(String(store.id), store.slug);

  const products = results?.hits ?? [];
  const total = results?.total ?? 0;
  const limit = results?.limit ?? 12;
  const currentPage = results?.page ?? page;
  const totalPages = Math.ceil(total / limit);

  const from = total === 0 ? 0 : (currentPage - 1) * limit + 1;
  const to = total === 0 ? 0 : from + products.length - 1;

  const applyPrice = (min, max) => {
    setFilters({
      minPrice: min === '' ? null : min,
      maxPrice: max === '' ? null : max,
    });
  };

  return (
    <section id="shop" className="sf-shop">
      <div className="container">
        <div className="sf-shop__head">
          <div>
            <span className="sf-eyebrow">Shop</span>
            <h2>All products</h2>
          </div>

          {results && (
            <span aria-live="polite">
              Showing {from}–{to} of {total} products
            </span>
          )}
        </div>

        <ProductSearchToolbar
          storeName={store.name}
          query={query}
          onQueryChange={setQuery}
          sort={sort}
          onSortChange={setSort}
          filterCount={activeFilters.filter(
            (item) => item.key !== 'query'
          ).length}
          filtersOpen={filtersOpen}
          onToggleFilters={() => setFiltersOpen((open) => !open)}
        />

        <ActiveFilters
          items={activeFilters}
          onRemove={removeFilter}
          onClearAll={clearAll}
        />

        <div className="sf-shop__layout">
          <ProductFilters
            facets={results?.facets}
            filters={filters}
            isOpen={filtersOpen}
            hasActive={hasActiveFilters}
            onToggleCategory={toggleCategory}
            onPriceChange={applyPrice}
            onAvailabilityChange={(availability) =>
              setFilters({ availability })
            }
            onClearAll={clearAll}
            onClose={() => setFiltersOpen(false)}
          />

          <div className="sf-shop__results" aria-busy={loading}>
            {loading && !results && (
              <LoadingState label="Loading products..." />
            )}

            {error && (
              <ErrorState
                title="Could not load products"
                message={error.message || 'Please try again.'}
                onRetry={() => window.location.reload()}
              />
            )}

            {results && products.length > 0 && (
              <>
                <div className="grid grid--products">
                  {products.map((product) => (
                    <ProductCard
                      key={`${product.storeId}:${product.id}`}
                      product={product}
                    />
                  ))}
                </div>

                <Pagination
                  page={currentPage}
                  totalPages={totalPages}
                  onChange={setPage}
                />
              </>
            )}

            {results && products.length === 0 && (
              <EmptyState
                title={
                  hasActiveFilters
                    ? 'No matching products'
                    : 'No products yet'
                }
                message={
                  hasActiveFilters
                    ? 'Try changing your search or filters.'
                    : 'This store has not added any products yet.'
                }
                action={
                  hasActiveFilters ? (
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={clearAll}
                    >
                      Clear filters
                    </button>
                  ) : null
                }
              />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
