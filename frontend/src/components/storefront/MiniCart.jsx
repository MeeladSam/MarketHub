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
  const { lines, count, guest, error, loading, setQuantity, removeItem, clearStore } = useCart();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  const priced = lines.every(({ product }) => Number.isFinite(product.price));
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
          {error && <p role="alert">{error}</p>}
          <div className="sf-minicart__head">
            <strong>Your {store.name} cart</strong>
            {lines.length > 0 && (
              <button type="button" className="link-btn" onClick={() => clearStore()}>
                Clear
              </button>
            )}
          </div>

          {lines.length === 0 ? (
            <p className="sf-minicart__empty">{guest
              ? <Link to="/login" state={{ returnTo: '/store/' + store.slug }}>Login to shop</Link>
              : loading ? 'Loading cart…' : error || 'Your cart is empty.'}</p>
          ) : (
            <>
              <ul className="sf-minicart__list" inert={loading}>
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
                        onChange={(q) => setQuantity(product.id, q)}
                      />
                    </div>
                    <button
                      type="button"
                      className="sf-minicart__remove"
                      aria-label={`Remove ${product.name}`}
                      onClick={() => removeItem(product.id)}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
              <div className="sf-minicart__total">
                <span>Subtotal</span>
                <strong>{priced ? formatMoney(subtotalCents / 100, store.currency) : 'Review cart'}</strong>
              </div>
              <Link to={'/cart?storeId=' + store.id}>Review cart</Link>
              {!loading && priced && <Link className="btn btn--primary" to={'/checkout?storeId=' + store.id}>
                Checkout
              </Link>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
