// src/components/homepage/TrendingProducts.jsx
import SectionHeader from '../common/SectionHeader.jsx';
import ProductCard from '../common/ProductCard.jsx';
import { getTrendingProducts, getStoreById } from '../../utils/data.js';

export default function TrendingProducts() {
  const items = getTrendingProducts(8);

  return (
    <section className="section">
      <div className="container">
        <SectionHeader
          eyebrow="Popular now"
          title="Trending products"
          subtitle="What shoppers are adding to their carts across all stores."
        />
        <div className="grid grid--products">
          {items.map((p) => (
            <ProductCard key={p.id} product={p} store={getStoreById(p.storeId)} />
          ))}
        </div>
      </div>
    </section>
  );
}