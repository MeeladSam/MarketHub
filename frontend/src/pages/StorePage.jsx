// src/pages/StorePage.jsx
import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import StoreShell from '../components/storefront/StoreShell.jsx';
import StoreHero from '../components/storefront/StoreHero.jsx';
import StoreHighlights from '../components/storefront/StoreHighlights.jsx';
import StoreProducts from '../components/storefront/StoreProducts.jsx';
import NotFoundPage from './NotFoundPage.jsx';
import { getStoreBySlug, getProductCount } from '../utils/data.js';

export default function StorePage() {
  const { slug } = useParams();
  const store = getStoreBySlug(slug);

  useEffect(() => {
    document.title = store ? `${store.name} – on MarketHub` : 'Store not found – MarketHub';
  }, [store]);

  if (!store) return <NotFoundPage standalone />;

  return (
    <StoreShell store={store}>
      <StoreHero store={store} productCount={getProductCount(store.id)} />
      <StoreHighlights store={store} />
      {/* key resets search state when navigating between stores */}
      <StoreProducts key={store.id} store={store} />
    </StoreShell>
  );
}