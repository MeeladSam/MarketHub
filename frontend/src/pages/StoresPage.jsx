// src/pages/StoresPage.jsx
import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import SearchBar from '../components/common/SearchBar.jsx';
import StoreCard from '../components/common/StoreCard.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import LoadingState from '../components/common/LoadingState.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import Pagination from '../components/common/Pagination.jsx';
import useApiResource from '../hooks/useApiResource.js';
import { fetchStores } from '../services/api/storefrontApi.js';
import { parsePageParam } from '../utils/pagination.js';
import { pluralize } from '../utils/format.js';

const PAGE_SIZE = 12;

export default function StoresPage() {
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const page = parsePageParam(params.get('page'));

  useEffect(() => {
    document.title = 'All stores – MarketHub';
  }, []);

  const { data, error, loading, reload } = useApiResource(
    (signal) => fetchStores({ q, page, limit: PAGE_SIZE }, signal),
    [q, page],
    { keepPrevious: true }
  );

  const update = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => {
      if (!value || (key === 'page' && value === 1)) next.delete(key);
      else next.set(key, String(value));
    });
    setParams(next);
  };

  return (
    <>
      <section className="page-head">
        <div className="container">
          <h1>{q ? `Results for “${q}”` : 'Explore stores'}</h1>
          <p>Search every store on MarketHub by name.</p>
          <SearchBar
          key={q}
            defaultValue={q}
            placeholder="Search stores…"
            onSearch={(value) => update({ q: value, page: null })}
          />
        </div>
      </section>

      <section className="section">
        <div className="container">
          {loading && !data && <LoadingState label="Loading stores…" />}
          {error && <ErrorState message={error.message} onRetry={reload} />}

          {data && data.items.length > 0 && (
            <div aria-busy={loading}>
              <p className="filters__count" aria-live="polite">
                {pluralize(data.total, 'store')}
              </p>
              <div className="grid grid--stores">
                {data.items.map((store) => (
                  <StoreCard key={store.id} store={store} />
                ))}
              </div>
              <Pagination page={data.page} totalPages={data.totalPages} onChange={(next) => update({ page: next })} />
            </div>
          )}

          {data && data.items.length === 0 && (
            <EmptyState
              title="No stores found"
              message={q ? `We couldn’t find a store matching “${q}”.` : 'There are no stores to show yet.'}
              action={
                q ? (
                  <button type="button" className="btn btn--primary" onClick={() => update({ q: null, page: null })}>
                    Clear search
                  </button>
                ) : null
              }
            />
          )}
        </div>
      </section>
    </>
  );
}
