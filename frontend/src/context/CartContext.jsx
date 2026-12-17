import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Frontend-only cart, keyed by storeId so every store has its own separate cart:
 *   cart = { [storeId]: { [productId]: { quantity, product: snapshot } } }
 *
 * The snapshot (name, price, image, stock) is DISPLAY data captured when the item was added.
 * It can be stale and is never authoritative. The Orders feature must re-read price and
 * stock on the server at checkout.
 */

const STORAGE_KEY = 'markethub-cart-v2';
export const MAX_PER_ORDER = 10;

export const getMaxQuantity = (product) =>
  Math.max(0, Math.min(Math.floor(Number(product?.stock)) || 0, MAX_PER_ORDER));

const CartContext = createContext(null);

const isId = (value) => typeof value === 'string' && /^\d{1,20}$/.test(value);

function toSnapshot(product) {
  return {
    id: String(product.id),
    storeId: String(product.storeId),
    storeSlug: product.storeSlug ?? null,
    name: product.name,
    price: product.price,
    currency: product.currency ?? null,
    image: product.image ?? null,
    stock: Number(product.stock) || 0,
    inStock: Boolean(product.inStock),
  };
}

/** Validates one stored line; anything malformed is dropped (localStorage is user-editable). */
function sanitizeLine(storeId, productId, line) {
  const p = line?.product;
  if (!p || p.id !== productId || p.storeId !== storeId) return null;
  if (typeof p.name !== 'string' || typeof p.price !== 'number' || !Number.isFinite(p.price) || p.price < 0) {
    return null;
  }
  if (!p.inStock) return null;

  const snapshot = {
    id: p.id,
    storeId: p.storeId,
    storeSlug: typeof p.storeSlug === 'string' ? p.storeSlug : null,
    name: p.name,
    price: p.price,
    currency: typeof p.currency === 'string' ? p.currency : null,
    image: typeof p.image === 'string' ? p.image : null,
    stock: Number(p.stock) || 0,
    inStock: true,
  };
  const quantity = Math.min(Math.floor(Number(line.quantity)), getMaxQuantity(snapshot));
  return quantity > 0 ? { quantity, product: snapshot } : null;
}

function loadCart() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const clean = {};
    Object.entries(parsed ?? {}).forEach(([storeId, lines]) => {
      if (!isId(storeId)) return;
      Object.entries(lines ?? {}).forEach(([productId, line]) => {
        if (!isId(productId)) return;
        const valid = sanitizeLine(storeId, productId, line);
        if (valid) clean[storeId] = { ...clean[storeId], [productId]: valid };
      });
    });
    return clean;
  } catch {
    return {};
  }
}

export function CartProvider({ children }) {
  const [cart, setCart] = useState(loadCart);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Storage may be unavailable (private mode); the cart still works in memory.
    }
  }, [cart]);

  const getQuantity = useCallback((storeId, productId) => cart[storeId]?.[productId]?.quantity ?? 0, [cart]);

  /** The product must belong to `storeId`; a product from another store is rejected. */
  const addItem = useCallback(
    (storeId, product, quantity = 1) => {
      if (!product || String(product.storeId) !== String(storeId) || !product.inStock || typeof product.price !== 'number') {
        return { ok: false, added: 0, reason: 'unavailable' };
      }

      const snapshot = toSnapshot(product);
      const max = getMaxQuantity(snapshot);
      const current = cart[storeId]?.[snapshot.id]?.quantity ?? 0;
      const next = Math.min(max, current + Math.max(1, Math.floor(quantity)));
      const added = next - current;
      if (added <= 0) return { ok: false, added: 0, reason: 'limit' };

      setCart((prev) => ({
        ...prev,
        [storeId]: { ...prev[storeId], [snapshot.id]: { quantity: next, product: snapshot } },
      }));
      return { ok: true, added, reachedLimit: next === max };
    },
    [cart]
  );

  const setQuantity = useCallback((storeId, productId, quantity) => {
    setCart((prev) => {
      const line = prev[storeId]?.[productId];
      if (!line) return prev;

      const q = Math.min(Math.floor(Number(quantity)) || 0, getMaxQuantity(line.product));
      const storeItems = { ...prev[storeId] };
      if (q > 0) storeItems[productId] = { ...line, quantity: q };
      else delete storeItems[productId];

      const next = { ...prev };
      if (Object.keys(storeItems).length) next[storeId] = storeItems;
      else delete next[storeId];
      return next;
    });
  }, []);

  const removeItem = useCallback((storeId, productId) => setQuantity(storeId, productId, 0), [setQuantity]);

  const clearStore = useCallback((storeId) => {
    setCart((prev) => {
      const next = { ...prev };
      delete next[storeId];
      return next;
    });
  }, []);

  const getStoreCount = useCallback(
    (storeId) => Object.values(cart[storeId] ?? {}).reduce((sum, line) => sum + line.quantity, 0),
    [cart]
  );

  const getStoreLines = useCallback(
    (storeId) => Object.values(cart[storeId] ?? {}).map((line) => ({ product: line.product, quantity: line.quantity })),
    [cart]
  );

  const value = useMemo(
    () => ({ getQuantity, addItem, setQuantity, removeItem, clearStore, getStoreCount, getStoreLines }),
    [getQuantity, addItem, setQuantity, removeItem, clearStore, getStoreCount, getStoreLines]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>.');
  return ctx;
}