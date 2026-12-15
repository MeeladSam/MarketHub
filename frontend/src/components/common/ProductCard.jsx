// src/components/common/ProductCard.jsx
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Rating from './Rating.jsx';
import { formatPrice, getProductPath } from '../../utils/data.js';
import { useCart } from '../../context/CartContext.jsx';

/**
 * Reusable in both contexts:
 *  - Marketplace: pass `store` to show a link to the owning store.
 *  - Storefront: omit `store`; styling is themed by the surrounding .storefront wrapper.
 * The product link and cart always use product.storeId, so they stay store-scoped.
 */
export default function ProductCard({ product, store }) {
  const { id, storeId, name, price, compareAt, image, rating, reviews, badge, inStock } = product;
  const to = getProductPath(product);
  const { addItem } = useCart();
  const [added, setAdded] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleAdd = () => {
    const result = addItem(storeId, id, 1);
    if (!result.ok) return;
    setAdded(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(false), 1400);
  };

  return (
    <article className={`product-card ${!inStock ? 'is-soldout' : ''}`}>
      <Link to={to} className="product-card__media" tabIndex={-1} aria-hidden="true">
        <img src={image} alt="" loading="lazy" />
        {badge && inStock && (
          <span className={`product-card__badge badge--${badge.toLowerCase()}`}>{badge}</span>
        )}
        {!inStock && <span className="product-card__badge badge--out">Sold out</span>}
      </Link>

      <div className="product-card__body">
        {store && (
          <Link to={`/store/${store.slug}`} className="product-card__store">
            {store.name}
          </Link>
        )}
        <h3 className="product-card__name">
          <Link to={to}>{name}</Link>
        </h3>
        <Rating value={rating} count={reviews} />
        <div className="product-card__footer">
          <div className="price">
            <strong>{formatPrice(price)}</strong>
            {compareAt && <s>{formatPrice(compareAt)}</s>}
          </div>
          <button
            type="button"
            className={`product-card__add ${added ? 'is-added' : ''}`}
            disabled={!inStock}
            onClick={handleAdd}
            aria-label={added ? `${name} added to cart` : `Add ${name} to cart`}
          >
            {added ? '✓' : '+'}
          </button>
        </div>
      </div>
    </article>
  );
}