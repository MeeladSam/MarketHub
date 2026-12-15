// src/components/storefront/RelatedProducts.jsx
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ProductCard from '../common/ProductCard.jsx';
import { getRelatedProducts } from '../../services/search/searchService.js';

/** Related products always come from the same store as `product`. */
export default function RelatedProducts({ product, storeSlug }) {
  const [items, setItems] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getRelatedProducts({ storeId: product.storeId, productId: product.id, limit: 4 })
      .then((related) => {
        if (!cancelled) setItems(related);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [product.storeId, product.id]);

  if (!items || items.length === 0) return null;

  return (
    <section className="sf-related" aria-labelledby="related-title">
      <div className="sf-related__head">
        <div>
          <span className="sf-eyebrow">You may also like</span>
          <h2 id="related-title">More from this store</h2>
        </div>
        <Link to={`/store/${storeSlug}`} state={{ scrollTo: 'shop' }}>
          View all →
        </Link>
      </div>
      <div className="grid grid--products">
        {items.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </section>
  );
}