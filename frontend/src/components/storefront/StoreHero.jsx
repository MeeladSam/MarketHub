// src/components/storefront/StoreHero.jsx
export default function StoreHero({ store, productCount }) {
  return (
    <section id="top" className="sf-hero" style={{ backgroundImage: `url(${store.banner})` }}>
      <div className="sf-hero__overlay" />
      <div className="container sf-hero__inner">
        <span className="sf-hero__tag">
          Est. {store.since} · {store.location}
        </span>
        <h1>{store.name}</h1>
        <p>{store.tagline}</p>
        <div className="sf-hero__actions">
          <a href="#shop" className="btn btn--primary btn--lg">
            Shop {productCount} products
          </a>
          <a href="#about" className="btn btn--outline-light btn--lg">
            Our story
          </a>
        </div>
      </div>
    </section>
  );
}