// src/components/homepage/FeaturedStores.jsx
import SectionHeader from '../common/SectionHeader.jsx';
import StoreCard from '../common/StoreCard.jsx';
import EmptyState from '../common/EmptyState.jsx';
import LoadingState from '../common/LoadingState.jsx';
import ErrorState from '../common/ErrorState.jsx';
import useApiResource from '../../hooks/useApiResource.js';
import { fetchStores } from '../../services/api/storefrontApi.js';

/** The API has no rating or popularity data yet, so stores are shown in name order. */
export default function FeaturedStores() {
  const { data, error, loading, reload } = useApiResource(
    (signal) => fetchStores({ limit: 3 }, signal),
    []
  );

  return (
    <section className="section section--gray">
      <div className="container">
        <SectionHeader
          eyebrow="Marketplace"
          title="Browse stores"
          subtitle="Independent shops, each with its own catalog."
          linkTo="/stores"
          linkLabel="View all stores"
        />

        {loading && <LoadingState label="Loading stores…" />}
        {error && <ErrorState message={error.message} onRetry={reload} />}

        {data && data.items.length > 0 && (
          <div className="grid grid--stores">
            {data.items.map((store) => (
              <StoreCard key={store.id} store={store} />
            ))}
          </div>
        )}
        {data && data.items.length === 0 && (
          <EmptyState title="No stores yet" message="Stores will appear here as soon as they are available." />
        )}
      </div>
    </section>
  );
}
