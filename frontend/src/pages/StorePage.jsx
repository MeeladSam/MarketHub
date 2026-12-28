// src/pages/StorePage.jsx
import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import StoreShell from '../components/storefront/StoreShell.jsx';
import StoreHero from '../components/storefront/StoreHero.jsx';
import StoreHighlights from '../components/storefront/StoreHighlights.jsx';
import StoreProducts from '../components/storefront/StoreProducts.jsx';
import LoadingState from '../components/common/LoadingState.jsx';
import ErrorState from '../components/common/ErrorState.jsx';
import NotFoundPage from './NotFoundPage.jsx';
import useApiResource from '../hooks/useApiResource.js';
import { fetchStoreBySlug } from '../services/api/storefrontApi.js';
import { isNotFoundError } from '../services/api/httpClient.js';

export default function StorePage() {
  const { slug } = useParams();
  const { data: store, error, loading, reload } = useApiResource(
    (signal) => fetchStoreBySlug(slug, signal),
    [slug]
  );

  useEffect(() => {
    document.title = store ? `${store.name} – on MarketHub` : 'MarketHub';
  }, [store]);

  if (loading) return <LoadingState standalone label="Loading store…" />;
  if (error) {
    return isNotFoundError(error) ? (
      <NotFoundPage standalone />
    ) : (
      <ErrorState standalone message={error.message} onRetry={reload} />
    );
  }

  return (
    <StoreShell store={store}>
      <StoreHero store={store} productCount={store.productCount ?? 0} />
      <StoreHighlights store={store} />
      {/* key resets pagination state when navigating between stores */}
      <StoreProducts key={store.id} store={store} />
    </StoreShell>
  );
}
