// src/components/common/ProductCard.jsx
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Rating from './Rating.jsx';
import Thumb from './Thumb.jsx';
import { formatMoney } from '../../utils/format.js';
import { canPurchase } from '../../utils/cart.js';
import useCart from '../../hooks/useCart.js';

/**
 * Reusable product card. The link and the cart always use the product's own store
 * (product.storeId / product.storeSlug), so they stay store-scoped.
 * `store` is optional and only used for a "sold by" link in marketplace views.
 */
export default function ProductCard({ product, store }) {
  const { id, storeId, name, price, currency, compareAt, image, rating, reviews, badge, inStock } = product;
  const storeSlug = product.storeSlug ?? store?.slug ?? null;
  const to = storeSlug ? `/store/${storeSlug}/product/${id}` : '/stores';

  const { addItem, loading, canShop } = useCart();
  const [added, setAdded] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleAdd = async () => {
    const result = await addItem(storeId, product, 1);
    if (!result) return;
    setAdded(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(false), 1400);
  };

  return (
    <article className={`product-card ${!inStock ? 'is-soldout' : ''}`}>
      <Link to={to} className="product-card__media" tabIndex={-1} aria-hidden="true">
        <Thumb src={image} label={name} />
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
        {!canPurchase(id) && <small>Online ordering unavailable. Contact the store.</small>}
        <div className="product-card__footer">
          <div className="price">
            <strong>{formatMoney(price, currency)}</strong>
            {compareAt && <s>{formatMoney(compareAt, currency)}</s>}
          </div>
          <button
            type="button"
            className={`product-card__add ${added ? 'is-added' : ''}`}
            disabled={!canShop || loading || !canPurchase(id) || !inStock || typeof price !== 'number'}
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
