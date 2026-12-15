// src/components/storefront/StoreProducts.jsx
import { useState } from 'react';
import ProductCard from '../common/ProductCard.jsx';
import EmptyState from '../common/EmptyState.jsx';
import ProductSearchToolbar from '../search/ProductSearchToolbar.jsx';
import ProductFilters from '../search/ProductFilters.jsx';
import ActiveFilters from '../search/ActiveFilters.jsx';
import useProductSearch from '../../hooks/useProductSearch.js';

/**
 * Searches ONLY the given store. The store id is passed to the search service,
 * which rejects requests without one and filters out any foreign products.
 */
export default function StoreProducts({ store }) {
  const search = useProductSearch(store.id);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const { results, loading, error, query, filters, sort, activeFilters, hasActiveFilters } = search;
  const filterCount = activeFilters.filter((item) => item.key !== 'query').length;
  const total = results?.total ?? 0;
  const catalogTotal = results?.catalogTotal ?? 0;

  return (
    <section id="shop" className="sf-shop">
      <div className="container">
        <div className="sf-shop__head">
          <div>
            <span className="sf-eyebrow">Shop</span>
            <h2>All products</h2>
          </div>
        </div>

        <ProductSearchToolbar
          storeName={store.name}
          query={query}
          onQueryChange={search.setQuery}
          sort={sort}
          onSortChange={search.setSort}
          filterCount={filterCount}
          filtersOpen={filtersOpen}
          onToggleFilters={() => setFiltersOpen((v) => !v)}
        />

        <div className="sf-shop__layout">
          <ProductFilters
            facets={results?.facets}
            filters={filters}
            isOpen={filtersOpen}
            hasActive={hasActiveFilters}
            onToggleCategory={search.toggleCategory}
            onPriceChange={(minPrice, maxPrice) => search.setFilters({ minPrice, maxPrice })}
            onRatingChange={(minRating) => search.setFilters({ minRating })}
            onAvailabilityChange={(availability) => search.setFilters({ availability })}
            onClearAll={search.clearAll}
            onClose={() => setFiltersOpen(false)}
          />

          <div className="sf-shop__results" aria-busy={loading}>
            <div className="sf-results-meta">
              <p className="sf-results-count" aria-live="polite">
                {results ? (
                  <>
                    Showing <strong>{total}</strong> of {catalogTotal} {catalogTotal === 1 ? 'product' : 'products'}
                  </>
                ) : (
                  'Loading products…'
                )}
              </p>
              <ActiveFilters items={activeFilters} onRemove={search.removeFilter} onClearAll={search.clearAll} />
            </div>

            {error && (
              <EmptyState title="Something went wrong" message="We couldn’t load products. Please try again." />
            )}

            {!error && results && results.hits.length > 0 && (
              <div className="grid grid--products">
                {results.hits.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            )}

            {!error && results && results.hits.length === 0 && (
              <EmptyState
                title="No products match your search"
                message={`Nothing in ${store.name} matches the current search and filters. Try removing a filter.`}
                action={
                  hasActiveFilters ? (
                    <button type="button" className="btn btn--primary" onClick={search.clearAll}>
                      Clear all filters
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