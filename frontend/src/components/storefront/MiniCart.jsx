// src/components/storefront/MiniCart.jsx
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import QuantitySelector from '../common/QuantitySelector.jsx';
import Thumb from '../common/Thumb.jsx';
import { formatMoney } from '../../utils/format.js';
import useCart from '../../hooks/useCart.js';
import { getMaxQuantity } from '../../utils/cart.js';

/** Cart dropdown for ONE store. It only lists items from `store.id`. */
export default function MiniCart({ store }) {
  const { getStoreLines, getStoreCount, setQuantity, removeItem, clearStore } = useCart();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  const lines = getStoreLines(store.id);
  const count = getStoreCount(store.id);
  // Integer cents avoid floating-point drift when summing prices.
  const subtotalCents = lines.reduce(
    (sum, { product, quantity }) => sum + Math.round(product.price * 100) * quantity,
    0
  );

  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="sf-minicart-wrap" ref={wrapRef}>
      <button
        type="button"
        className="sf-cart"
        aria-label={`Open cart, ${count} ${count === 1 ? 'item' : 'items'}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        🛍 <span>{count}</span>
      </button>

      {open && (
        <div className="sf-minicart" role="dialog" aria-label={`${store.name} cart`}>
          <div className="sf-minicart__head">
            <strong>Your {store.name} cart</strong>
            {lines.length > 0 && (
              <button type="button" className="link-btn" onClick={() => clearStore(store.id)}>
                Clear
              </button>
            )}
          </div>

          {lines.length === 0 ? (
            <p className="sf-minicart__empty">Your cart is empty. Add something you love.</p>
          ) : (
            <>
              <ul className="sf-minicart__list">
                {lines.map(({ product, quantity }) => (
                  <li key={product.id} className="sf-minicart__line">
                    <Thumb src={product.image} label={product.name} />
                    <div>
                      <Link
                        to={`/store/${product.storeSlug ?? store.slug}/product/${product.id}`}
                        onClick={() => setOpen(false)}
                      >
                        {product.name}
                      </Link>
                      <span>{formatMoney(product.price, product.currency)}</span>
                      <QuantitySelector
                        size="sm"
                        value={quantity}
                        max={getMaxQuantity(product)}
                        label={`Quantity of ${product.name}`}
                        onChange={(q) => setQuantity(store.id, product.id, q)}
                      />
                    </div>
                    <button
                      type="button"
                      className="sf-minicart__remove"
                      aria-label={`Remove ${product.name}`}
                      onClick={() => removeItem(store.id, product.id)}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
              <div className="sf-minicart__total">
                <span>Subtotal</span>
                <strong>{formatMoney(subtotalCents / 100, lines[0].product.currency)}</strong>
              </div>
              <button type="button" className="btn btn--primary" disabled>
                Checkout (coming soon)
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}