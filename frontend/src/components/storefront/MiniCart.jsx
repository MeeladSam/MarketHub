// src/components/storefront/MiniCart.jsx
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart, getMaxQuantity } from '../../context/CartContext.jsx';
import QuantitySelector from '../common/QuantitySelector.jsx';
import { formatPrice, getProductPath } from '../../utils/data.js';

/** Cart dropdown for ONE store. It only lists items from `store.id`. */
export default function MiniCart({ store }) {
  const { getStoreLines, getStoreCount, setQuantity, removeItem, clearStore } = useCart();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  const lines = getStoreLines(store.id);
  const count = getStoreCount(store.id);
  const subtotal = lines.reduce((sum, { product, quantity }) => sum + product.price * quantity, 0);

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
                    <img src={product.image} alt="" />
                    <div>
                      <Link to={getProductPath(product)} onClick={() => setOpen(false)}>
                        {product.name}
                      </Link>
                      <span>{formatPrice(product.price)}</span>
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
                <strong>{formatPrice(subtotal)}</strong>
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