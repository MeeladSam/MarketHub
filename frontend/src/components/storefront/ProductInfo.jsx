// src/components/storefront/ProductInfo.jsx
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Rating from '../common/Rating.jsx';
import QuantitySelector from '../common/QuantitySelector.jsx';
import { formatMoney } from '../../utils/format.js';
import useCart from '../../hooks/useCart.js';
import {
  getMaxQuantity,
  MAX_PER_ORDER,
} from '../../utils/cart.js';

function stockStatus(product) {
  if (!product.inStock) return { level: 'out', label: 'Sold out' };
  if (product.stock <= 5) return { level: 'low', label: `Only ${product.stock} left in stock` };
  return { level: 'in', label: 'In stock' };
}

export default function ProductInfo({ store, product }) {
  const { addItem, getQuantity } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [feedback, setFeedback] = useState(null);

  const status = stockStatus(product);
  const inCart = getQuantity(store.id, product.id);
  const remaining = Math.max(0, getMaxQuantity(product) - inCart);
  const qty = Math.min(quantity, Math.max(remaining, 1));
  const hasPrice = typeof product.price === 'number';
  const savings =
    product.compareAt && hasPrice ? Math.round((1 - product.price / product.compareAt) * 100) : 0;

  const handleAdd = () => {
    const result = addItem(store.id, product, qty);
    if (result.ok) {
      setFeedback({
        type: 'success',
        text: `Added ${result.added} ${result.added === 1 ? 'item' : 'items'} to your cart.${
          result.reachedLimit ? ' You’ve reached the maximum for this product.' : ''
        }`,
      });
      setQuantity(1);
    } else {
      setFeedback({
        type: 'error',
        text:
          result.reason === 'limit'
            ? 'You already have the maximum quantity of this product in your cart.'
            : 'This product is currently unavailable.',
      });
    }
  };

  const buttonLabel = !product.inStock
    ? 'Sold out'
    : remaining === 0
      ? 'Maximum quantity in cart'
      : `Add to cart · ${formatMoney(product.price * qty, product.currency)}`;

  return (
    <div className="pinfo">
      {product.category && <span className="pinfo__category">{product.category}</span>}
      <h1>{product.name}</h1>
      <Rating value={product.rating} count={product.reviews} />

      <div className="pinfo__price">
        <strong>{formatMoney(product.price, product.currency)}</strong>
        {product.compareAt && <s>{formatMoney(product.compareAt, product.currency)}</s>}
        {savings > 0 && <span className="pinfo__save">Save {savings}%</span>}
      </div>

      <p className={`stock stock--${status.level}`} role="status">
        {status.label}
      </p>

      {product.description ? (
        <p className="pinfo__desc">{product.description}</p>
      ) : (
        <p className="pinfo__desc pinfo__nodesc">No description available yet.</p>
      )}

      <div className="pinfo__buy">
        <QuantitySelector value={qty} max={Math.max(remaining, 1)} onChange={setQuantity} label="Quantity" />
        <button
          type="button"
          className="btn btn--primary btn--lg"
          onClick={handleAdd}
          disabled={!product.inStock || remaining === 0 || !hasPrice}
        >
          {buttonLabel}
        </button>
      </div>

      {(inCart > 0 || product.stock > MAX_PER_ORDER) && (
        <p className="pinfo__note">
          {inCart > 0 && <>In your cart: {inCart}. </>}
          {product.stock > MAX_PER_ORDER && <>Limit {MAX_PER_ORDER} per order.</>}
        </p>
      )}

      {feedback && (
        <p className={`pinfo__feedback pinfo__feedback--${feedback.type}`} role="status">
          {feedback.text}
        </p>
      )}

      <dl className="pinfo__meta">
        {product.sku && (
          <div>
            <dt>SKU</dt>
            <dd>{product.sku}</dd>
          </div>
        )}
        {product.category && (
          <div>
            <dt>Category</dt>
            <dd>{product.category}</dd>
          </div>
        )}
        <div>
          <dt>Sold by</dt>
          <dd>
            <Link to={`/store/${store.slug}`}>{store.name}</Link>
          </dd>
        </div>
      </dl>

      {store.highlights.length > 0 && (
        <ul className="pinfo__perks">
          {store.highlights.map((h) => (
            <li key={h}>
              <span aria-hidden="true">✓</span>
              {h}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}