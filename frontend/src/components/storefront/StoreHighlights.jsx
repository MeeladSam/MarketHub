// src/components/storefront/StoreHighlights.jsx
import Rating from '../common/Rating.jsx';
import { formatYear } from '../../utils/format.js';

export default function StoreHighlights({ store }) {
  const joined = formatYear(store.createdAt);
  const facts = [];

  if (joined) facts.push({ label: 'On MarketHub since', value: joined });
  if (store.since) facts.push({ label: 'Founded', value: store.since });
  if (store.location) facts.push({ label: 'Based in', value: store.location });

  if (typeof store.productCount === 'number') {
    facts.push({
      label: 'Products',
      value: store.productCount.toLocaleString(),
    });
  }

  if (typeof store.reviews === 'number') {
    facts.push({
      label: 'Reviews',
      value: store.reviews.toLocaleString(),
    });
  }

  const hasRating = typeof store.rating === 'number';

  return (
    <>
      {store.highlights.length > 0 && (
        <section className="sf-highlights">
          <div className="container sf-highlights__inner">
            {store.highlights.map((h) => (
              <div key={h} className="sf-highlight">
                <span aria-hidden="true">✓</span>
                {h}
              </div>
            ))}
          </div>
        </section>
      )}

      {(facts.length > 0 || hasRating) && (
        <section id="about" className="sf-about">
          <div className="container sf-about__inner">
            <div>
              <span className="sf-eyebrow">Store information</span>
              <h2>About {store.name}</h2>

              {hasRating && (
                <div className="sf-about__rating">
                  <Rating value={store.rating} count={store.reviews} />
                  <span>from verified customers</span>
                </div>
              )}
            </div>

            {facts.length > 0 && (
              <dl className="sf-facts">
                {facts.map((fact) => (
                  <div key={fact.label}>
                    <dt>{fact.label}</dt>
                    <dd>{fact.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </section>
      )}
    </>
  );
}
