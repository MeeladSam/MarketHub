export const MAX_PER_ORDER = 99;

export const getMaxQuantity = (product) =>
  Math.max(
    0,
    Math.min(
      Math.floor(Number(product?.stock)) || 0,
      MAX_PER_ORDER
    )
  );

// Catalog IDs stay exact strings. Checkout currently requires safe integer IDs.
export function canPurchase(id) {
  return typeof id === 'string' && /^[1-9]\d{0,15}$/.test(id) && Number.isSafeInteger(Number(id))
}
