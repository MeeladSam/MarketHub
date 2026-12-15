// src/context/CartContext.jsx
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getStoreProduct } from '../utils/data.js';

/**
 * Frontend-only cart. State is keyed by storeId, so every store has its own
 * separate cart and a product can only be added through its own store's id.
 *   cart = { [storeId]: { [productId]: quantity } }
 */

const STORAGE_KEY = 'markethub-cart-v1';
export const MAX_PER_ORDER = 10;

export const getMaxQuantity = (product) => Math.max(0, Math.min(product.stock ?? 0, MAX_PER_ORDER));

const CartContext = createContext(null);

function loadCart() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const clean = {};
    Object.entries(parsed).forEach(([storeId, items]) => {
      Object.entries(items ?? {}).forEach(([productId, qty]) => {
        const product = getStoreProduct(storeId, productId); // drops unknown / cross-store ids
        if (!product || !product.inStock) return;
        const q = Math.min(Math.floor(Number(qty)), getMaxQuantity(product));
        if (q > 0) clean[storeId] = { ...clean[storeId], [productId]: q };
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

  const getQuantity = useCallback((storeId, productId) => cart[storeId]?.[productId] ?? 0, [cart]);

  const addItem = useCallback(
    (storeId, productId, quantity = 1) => {
      const product = getStoreProduct(storeId, productId);
      if (!product || !product.inStock) return { ok: false, added: 0, reason: 'unavailable' };

      const max = getMaxQuantity(product);
      const current = cart[storeId]?.[productId] ?? 0;
      const next = Math.min(max, current + Math.max(1, Math.floor(quantity)));
      const added = next - current;
      if (added <= 0) return { ok: false, added: 0, reason: 'limit' };

      setCart((prev) => ({ ...prev, [storeId]: { ...prev[storeId], [productId]: next } }));
      return { ok: true, added, reachedLimit: next === max };
    },
    [cart]
  );

  const setQuantity = useCallback((storeId, productId, quantity) => {
    const product = getStoreProduct(storeId, productId);
    if (!product) return;
    const q = Math.min(Math.floor(Number(quantity)) || 0, getMaxQuantity(product));

    setCart((prev) => {
      const storeItems = { ...(prev[storeId] ?? {}) };
      if (q > 0) storeItems[productId] = q;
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
    (storeId) => Object.values(cart[storeId] ?? {}).reduce((sum, q) => sum + q, 0),
    [cart]
  );

  const getStoreLines = useCallback(
    (storeId) =>
      Object.entries(cart[storeId] ?? {})
        .map(([productId, quantity]) => ({ product: getStoreProduct(storeId, productId), quantity }))
        .filter((line) => line.product),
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