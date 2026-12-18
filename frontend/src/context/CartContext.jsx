
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import CartContext from './cartContext.js';
import { getMaxQuantity } from '../utils/cart.js';

const STORAGE_KEY = 'markethub-cart-v2';

/**
 * Frontend-only cart, keyed by storeId:
 * cart = {
 *   [storeId]: {
 *     [productId]: { quantity, product: snapshot }
 *   }
 * }
 *
 * The snapshot is display data only.
 * The backend must re-check price and stock at checkout.
 */

const isId = (value) =>
  typeof value === 'string' && /^\d{1,20}$/.test(value);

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

/**
 * Validates one stored line.
 * Malformed localStorage data is discarded.
 */
function sanitizeLine(storeId, productId, line) {
  const product = line?.product;

  if (
    !product ||
    product.id !== productId ||
    product.storeId !== storeId
  ) {
    return null;
  }

  if (
    typeof product.name !== 'string' ||
    typeof product.price !== 'number' ||
    !Number.isFinite(product.price) ||
    product.price < 0
  ) {
    return null;
  }

  if (!product.inStock) {
    return null;
  }

  const snapshot = {
    id: product.id,
    storeId: product.storeId,
    storeSlug:
      typeof product.storeSlug === 'string'
        ? product.storeSlug
        : null,
    name: product.name,
    price: product.price,
    currency:
      typeof product.currency === 'string'
        ? product.currency
        : null,
    image:
      typeof product.image === 'string'
        ? product.image
        : null,
    stock: Number(product.stock) || 0,
    inStock: true,
  };

  const quantity = Math.min(
    Math.floor(Number(line.quantity)),
    getMaxQuantity(snapshot)
  );

  return quantity > 0
    ? { quantity, product: snapshot }
    : null;
}

function loadCart() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw);
    const clean = {};

    Object.entries(parsed ?? {}).forEach(([storeId, lines]) => {
      if (!isId(storeId)) {
        return;
      }

      Object.entries(lines ?? {}).forEach(([productId, line]) => {
        if (!isId(productId)) {
          return;
        }

        const valid = sanitizeLine(storeId, productId, line);

        if (valid) {
          clean[storeId] = {
            ...clean[storeId],
            [productId]: valid,
          };
        }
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
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(cart)
      );
    } catch {
      // Cart remains usable in memory if storage is unavailable.
    }
  }, [cart]);

  const getQuantity = useCallback(
    (storeId, productId) =>
      cart[storeId]?.[productId]?.quantity ?? 0,
    [cart]
  );

  const addItem = useCallback(
    (storeId, product, quantity = 1) => {
      if (
        !product ||
        String(product.storeId) !== String(storeId) ||
        !product.inStock ||
        typeof product.price !== 'number'
      ) {
        return {
          ok: false,
          added: 0,
          reason: 'unavailable',
        };
      }

      const snapshot = toSnapshot(product);
      const max = getMaxQuantity(snapshot);

      const current =
        cart[storeId]?.[snapshot.id]?.quantity ?? 0;

      const next = Math.min(
        max,
        current + Math.max(1, Math.floor(quantity))
      );

      const added = next - current;

      if (added <= 0) {
        return {
          ok: false,
          added: 0,
          reason: 'limit',
        };
      }

      setCart((previous) => ({
        ...previous,
        [storeId]: {
          ...previous[storeId],
          [snapshot.id]: {
            quantity: next,
            product: snapshot,
          },
        },
      }));

      return {
        ok: true,
        added,
        reachedLimit: next === max,
      };
    },
    [cart]
  );

  const setQuantity = useCallback(
    (storeId, productId, quantity) => {
      setCart((previous) => {
        const line = previous[storeId]?.[productId];

        if (!line) {
          return previous;
        }

        const nextQuantity = Math.min(
          Math.floor(Number(quantity)) || 0,
          getMaxQuantity(line.product)
        );

        const storeItems = {
          ...previous[storeId],
        };

        if (nextQuantity > 0) {
          storeItems[productId] = {
            ...line,
            quantity: nextQuantity,
          };
        } else {
          delete storeItems[productId];
        }

        const next = { ...previous };

        if (Object.keys(storeItems).length > 0) {
          next[storeId] = storeItems;
        } else {
          delete next[storeId];
        }

        return next;
      });
    },
    []
  );

  const removeItem = useCallback(
    (storeId, productId) =>
      setQuantity(storeId, productId, 0),
    [setQuantity]
  );

  const clearStore = useCallback((storeId) => {
    setCart((previous) => {
      const next = { ...previous };
      delete next[storeId];
      return next;
    });
  }, []);

  const getStoreCount = useCallback(
    (storeId) =>
      Object.values(cart[storeId] ?? {}).reduce(
        (sum, line) => sum + line.quantity,
        0
      ),
    [cart]
  );

  const getStoreLines = useCallback(
    (storeId) =>
      Object.values(cart[storeId] ?? {}).map((line) => ({
        product: line.product,
        quantity: line.quantity,
      })),
    [cart]
  );

  const value = useMemo(
    () => ({
      getQuantity,
      addItem,
      setQuantity,
      removeItem,
      clearStore,
      getStoreCount,
      getStoreLines,
    }),
    [
      getQuantity,
      addItem,
      setQuantity,
      removeItem,
      clearStore,
      getStoreCount,
      getStoreLines,
    ]
  );

  return (
    <CartContext.Provider value={value}>
      {children}
    </CartContext.Provider>
  );
}
