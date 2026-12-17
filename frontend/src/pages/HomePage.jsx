// src/pages/HomePage.jsx
import { useEffect } from 'react';
import Hero from '../components/homepage/Hero.jsx';
import CategoryGrid from '../components/homepage/CategoryGrid.jsx';
import FeaturedStores from '../components/homepage/FeaturedStores.jsx';
import MerchantCta from '../components/homepage/MerchantCta.jsx';

// "Trending products" is removed until an endpoint provides cross-store product popularity.
export default function HomePage() {
  useEffect(() => {
    document.title = 'MarketHub – Discover independent stores';
  }, []);

  return (
    <>
      <Hero />
      <CategoryGrid />
      <FeaturedStores />
      <MerchantCta />
    </>
  );
}