// src/components/storefront/StoreHero.jsx
import { formatYear } from '../../utils/format.js';

export default function StoreHero({ store, productCount }) {
  const style = store.banner ? { backgroundImage: `url(${JSON.stringify(store.banner)})` } : undefined;

  const joined = formatYear(store.createdAt);
  const tag = [
    store.since ? `Est. ${store.since}` : null,
    store.location,
    joined ? `On MarketHub since ${joined}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section id="top" className={`sf-hero ${store.banner ? '' : 'sf-hero--plain'}`} style={style}>
      <div className="sf-hero__overlay" />
      <div className="container sf-hero__inner">
        {tag && <span className="sf-hero__tag">{tag}</span>}
        <h1>{store.name}</h1>
        {store.tagline && <p>{store.tagline}</p>}
        <div className="sf-hero__actions">
          <a href="#shop" className="btn btn--primary btn--lg">
            {productCount > 0 ? `Shop ${productCount.toLocaleString()} products` : 'Visit the shop'}
          </a>
          <a href="#about" className="btn btn--outline-light btn--lg">
            About the store
          </a>
        </div>
      </div>
    </section>
  );
}
