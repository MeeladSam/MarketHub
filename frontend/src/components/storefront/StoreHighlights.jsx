// src/components/storefront/StoreHighlights.jsx
import Rating from '../common/Rating.jsx';

export default function StoreHighlights({ store }) {
  return (
    <>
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

      <section id="about" className="sf-about">
        <div className="container sf-about__inner">
          <div>
            <span className="sf-eyebrow">About us</span>
            <h2>The story behind {store.name}</h2>
            <p>{store.description}</p>
            <div className="sf-about__rating">
              <Rating value={store.rating} count={store.reviews} />
              <span>from verified customers</span>
            </div>
          </div>
          <dl className="sf-facts">
            <div>
              <dt>Founded</dt>
              <dd>{store.since}</dd>
            </div>
            <div>
              <dt>Based in</dt>
              <dd>{store.location}</dd>
            </div>
            <div>
              <dt>Reviews</dt>
              <dd>{store.reviews.toLocaleString()}</dd>
            </div>
          </dl>
        </div>
      </section>
    </>
  );
}