
export const MAX_PER_ORDER = 10;

export const getMaxQuantity = (product) =>
  Math.max(
    0,
    Math.min(
      Math.floor(Number(product?.stock)) || 0,
      MAX_PER_ORDER
    )
  );
