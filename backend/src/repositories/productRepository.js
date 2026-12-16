'use strict';

const { query } = require('./db');

// BIGINT ids and DECIMAL prices are read as text, so no precision is lost in transit.
const PRODUCT_COLUMNS = `
  CAST(p.id AS CHAR) AS id,
  CAST(p.store_id AS CHAR) AS storeId,
  p.sku, p.title, p.category,
  CAST(p.price AS CHAR) AS price,
  p.stock_qty AS stockQty,
  p.created_at AS createdAt`;

// A product is only visible when its tenant matches its store's tenant.
const STORE_JOIN = 'INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id';

async function findActiveByStore({ storeId, tenantId, limit, offset }) {
  const rows = await query(
    `SELECT ${PRODUCT_COLUMNS}
       FROM products p
       ${STORE_JOIN}
      WHERE p.store_id = CAST(? AS UNSIGNED)
        AND p.tenant_id = ?
        AND p.is_active = 1
      ORDER BY p.created_at DESC, p.id DESC
      LIMIT ? OFFSET ?`,
    [storeId, tenantId, limit, offset]
  );

  const [{ total }] = await query(
    `SELECT COUNT(*) AS total
       FROM products p
       ${STORE_JOIN}
      WHERE p.store_id = CAST(? AS UNSIGNED)
        AND p.tenant_id = ?
        AND p.is_active = 1`,
    [storeId, tenantId]
  );

  return { rows, total: Number(total) };
}

async function findActiveById(productId) {
  const rows = await query(
    `SELECT ${PRODUCT_COLUMNS},
            p.tenant_id AS tenantId,
            s.slug AS storeSlug, s.name AS storeName, s.currency AS storeCurrency
       FROM products p
       ${STORE_JOIN}
      WHERE p.id = CAST(? AS UNSIGNED)
        AND p.is_active = 1
      LIMIT 1`,
    [productId]
  );
  return rows[0] ?? null;
}

/** storeId / tenantId / category come from the already-loaded product row, never from the client. */
async function findRelated({ storeId, tenantId, productId, category, limit }) {
  return query(
    `SELECT ${PRODUCT_COLUMNS}
       FROM products p
       ${STORE_JOIN}
      WHERE p.store_id = CAST(? AS UNSIGNED)
        AND p.tenant_id = ?
        AND p.is_active = 1
        AND p.id <> CAST(? AS UNSIGNED)
      ORDER BY (p.category <=> ?) DESC, p.created_at DESC, p.id DESC
      LIMIT ?`,
    [storeId, tenantId, productId, category, limit]
  );
}

module.exports = { findActiveByStore, findActiveById, findRelated };