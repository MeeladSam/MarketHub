// src/components/storefront/StoreProducts.jsx
import { useSearchParams } from 'react-router-dom';
import ProductCard from '../common/ProductCard.jsx';
import EmptyState from '../common/EmptyState.jsx';
import LoadingState from '../common/LoadingState.jsx';
import ErrorState from '../common/ErrorState.jsx';
import Pagination from '../common/Pagination.jsx';
import useApiResource from '../../hooks/useApiResource.js';
import { fetchStoreProducts } from '../../services/api/storefrontApi.js';
import { parsePageParam } from '../../utils/pagination.js';

const PAGE_SIZE = 12;

/**
 * Paginated catalog of ONE store, loaded from the API with that store's id.
 * Product search, filters and sorting are intentionally not offered here: they belong to the
 * Search feature (Elasticsearch). The toolbar and filter components remain in the project,
 * ready to be reconnected to that feature's API.
 */
export default function StoreProducts({ store }) {
  const [params, setParams] = useSearchParams();
  const page = parsePageParam(params.get('page'));

  const { data, error, loading, reload } = useApiResource(
    (signal) => fetchStoreProducts(store, { page, limit: PAGE_SIZE }, signal),
    [store.id, page],
    { keepPrevious: true }
  );

  const goToPage = (next) => {
    const nextParams = new URLSearchParams(params);
    if (next <= 1) nextParams.delete('page');
    else nextParams.set('page', String(next));
    setParams(nextParams);
    document.getElementById('shop')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const from = data ? (data.page - 1) * data.limit + 1 : 0;
  const to = data ? from + data.items.length - 1 : 0;

  return (
    <section id="shop" className="sf-shop">
      <div className="container">
        <div className="sf-shop__head">
          <div>
            <span className="sf-eyebrow">Shop</span>
            <h2>All products</h2>
          </div>
          {data && data.total > 0 && data.items.length > 0 && (
            <p className="sf-results-count" aria-live="polite">
              Showing <strong>{from}–{to}</strong> of {data.total.toLocaleString()} products
            </p>
          )}
        </div>

        {loading && !data && <LoadingState label="Loading products…" />}
        {error && <ErrorState message={error.message} onRetry={reload} />}

        {data && data.items.length > 0 && (
          <div className="sf-shop__results" aria-busy={loading}>
            <div className="grid grid--products">
              {data.items.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
            <Pagination page={data.page} totalPages={data.totalPages} onChange={goToPage} />
          </div>
        )}

        {data && data.items.length === 0 && data.total === 0 && (
          <EmptyState title="No products yet" message={`${store.name} hasn’t listed any products yet.`} />
        )}

        {data && data.items.length === 0 && data.total > 0 && (
          <EmptyState
            title="That page doesn’t exist"
            message="There are no products on this page."
            action={
              <button type="button" className="btn btn--primary" onClick={() => goToPage(1)}>
                Back to the first page
              </button>
            }
          />
        )}
      </div>
    </section>
  );
}