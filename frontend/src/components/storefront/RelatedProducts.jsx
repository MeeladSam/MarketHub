// src/components/storefront/RelatedProducts.jsx
import { Link } from 'react-router-dom';
import ProductCard from '../common/ProductCard.jsx';
import useApiResource from '../../hooks/useApiResource.js';
import { fetchRelatedProducts } from '../../services/api/storefrontApi.js';

/** Related products come from the API and always belong to the same store as `product`. */
export default function RelatedProducts({ product }) {
  const { data } = useApiResource((signal) => fetchRelatedProducts(product, signal), [product.id]);

  // Related products are optional content: stay silent while loading, on error, or when empty.
  if (!data || data.length === 0) return null;

  return (
    <section className="sf-related" aria-labelledby="related-title">
      <div className="sf-related__head">
        <div>
          <span className="sf-eyebrow">You may also like</span>
          <h2 id="related-title">More from this store</h2>
        </div>
        <Link to={`/store/${product.storeSlug}`} state={{ scrollTo: 'shop' }}>
          View all →
        </Link>
      </div>
      <div className="grid grid--products">
        {data.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </section>
  );
}
