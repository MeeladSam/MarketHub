
import { useEffect } from 'react';
import Hero from '../components/homepage/Hero.jsx';
import FeaturedStores from '../components/homepage/FeaturedStores.jsx';
import MerchantCta from '../components/homepage/MerchantCta.jsx';
import useApiResource from '../hooks/useApiResource.js';
import { fetchMarketplaceStats } from '../services/api/storefrontApi.js';

// "Trending products" is removed until an endpoint provides cross-store product popularity.
export default function HomePage() {
  const {
    data: stats,
  } = useApiResource(
    (signal) => fetchMarketplaceStats(signal),
    []
  );

  useEffect(() => {
    document.title = 'MarketHub - Discover independent stores';
  }, []);

  return (
    <>
      <Hero
        storeCount={stats?.storeCount}
        productCount={stats?.productCount}
      />
      <FeaturedStores />
      <MerchantCta />
    </>
  );
}
