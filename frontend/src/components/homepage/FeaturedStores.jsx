// src/components/homepage/FeaturedStores.jsx
import SectionHeader from '../common/SectionHeader.jsx';
import StoreCard from '../common/StoreCard.jsx';
import { getFeaturedStores } from '../../utils/data.js';

export default function FeaturedStores() {
  const featured = getFeaturedStores(3);

  return (
    <section className="section section--gray">
      <div className="container">
        <SectionHeader
          eyebrow="Top rated"
          title="Featured stores"
          subtitle="Highly rated shops loved by the MarketHub community."
          linkTo="/stores"
          linkLabel="View all stores"
        />
        <div className="grid grid--stores">
          {featured.map((s) => (
            <StoreCard key={s.id} store={s} />
          ))}
        </div>
      </div>
    </section>
  );
}