// src/components/storefront/ProductGallery.jsx
import { useState } from 'react';

export default function ProductGallery({ images, name, badge }) {
  const [active, setActive] = useState(0);
  const total = images.length;
  const go = (index) => setActive((index + total) % total);
  const current = images[active];

  return (
    <div className="gallery">
      <div className="gallery__main">
        <img src={current.src} alt={`${name}, image ${active + 1} of ${total}`} />
        {badge && <span className={`product-card__badge badge--${badge.toLowerCase()}`}>{badge}</span>}

        {total > 1 && (
          <>
            <button
              type="button"
              className="gallery__nav gallery__nav--prev"
              onClick={() => go(active - 1)}
              aria-label="Previous image"
            >
              ‹
            </button>
            <button
              type="button"
              className="gallery__nav gallery__nav--next"
              onClick={() => go(active + 1)}
              aria-label="Next image"
            >
              ›
            </button>
          </>
        )}
      </div>

      {total > 1 && (
        <ul className="gallery__thumbs">
          {images.map((image, i) => (
            <li key={image.src}>
              <button
                type="button"
                className={`gallery__thumb ${i === active ? 'is-active' : ''}`}
                onClick={() => setActive(i)}
                aria-label={`Show image ${i + 1}`}
                aria-pressed={i === active}
              >
                <img src={image.thumb} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}