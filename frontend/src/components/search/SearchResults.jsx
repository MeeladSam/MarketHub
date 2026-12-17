// src/components/search/SearchResults.jsx
import { Link } from 'react-router-dom';
import StoreCard from '../common/StoreCard.jsx';
import ProductCard from '../common/ProductCard.jsx';
import EmptyState from '../common/EmptyState.jsx';
import { getStoreById } from '../../utils/data.js';

export default function SearchResults({ stores, matchedProducts, query }) {
  if (stores.length === 0 && matchedProducts.length === 0) {
    return (
      <EmptyState
        title="No stores found"
        message={query ? `We couldn’t find anything for “${query}”. Try a different keyword or category.` : 'No stores in this category yet.'}
        action={
          <Link to="/stores" className="btn btn--primary">
            Clear filters
          </Link>
        }
      />
    );
  }

  return (
    <>
      {stores.length > 0 && (
        <div className="grid grid--stores">
          {stores.map((s) => (
            <StoreCard key={s.id} store={s} />
          ))}
        </div>
      )}

      {matchedProducts.length > 0 && (
        <section className="results-products">
          <h2>Matching products</h2>
          <p>Products across stores that match “{query}”.</p>
          <div className="grid grid--products">
            {matchedProducts.slice(0, 8).map((p) => (
              <ProductCard key={p.id} product={p} store={getStoreById(p.storeId)} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}