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

/**
 * Store listing. storeId and tenantId come from the already-loaded stores row, so
 * (store_id, tenant_id) is guaranteed to match that store's own tenant. That is why no
 * join to `stores` is needed here.
 *
 * Deferred join: the inner query selects only the page's ids (it can be satisfied from an
 * index if one covers the predicate and sort); the outer query then fetches full rows for
 * just those ids. The outer ON repeats store_id/tenant_id so partition pruning still applies.
 * Whether this beats a plain OFFSET query on your data must be confirmed with EXPLAIN ANALYZE
 * (scripts/sql/02-explain-storefront.sql has both variants).
 */
async function findActiveByStore({ storeId, tenantId, limit, offset }) {
  const rows = await query(
    `SELECT ${PRODUCT_COLUMNS}
       FROM (
         SELECT pp.id
           FROM products pp
          WHERE pp.store_id = CAST(? AS UNSIGNED)
            AND pp.tenant_id = ?
            AND pp.is_active = 1
          ORDER BY pp.created_at DESC, pp.id DESC
          LIMIT ? OFFSET ?
       ) page
      INNER JOIN products p
              ON p.id = page.id
             AND p.store_id = CAST(? AS UNSIGNED)
             AND p.tenant_id = ?
      ORDER BY p.created_at DESC, p.id DESC`,
    [storeId, tenantId, limit, offset, storeId, tenantId],
    'products.listByStore'
  );

  const [{ total }] = await query(
    `SELECT COUNT(*) AS total
       FROM products p
      WHERE p.store_id = CAST(? AS UNSIGNED)
        AND p.tenant_id = ?
        AND p.is_active = 1`,
    [storeId, tenantId],
    'products.countByStore'
  );

  return { rows, total: Number(total) };
}

/**
 * Lookup by id only (the API contract has no store in the path), so this is the one query
 * that cannot filter by store_id/tenant_id up front. The join to `stores` makes sure the
 * product's tenant matches its store's tenant before anything is returned.
 */
async function findActiveById(productId) {
  const rows = await query(
    `SELECT ${PRODUCT_COLUMNS},
            p.tenant_id AS tenantId,
            s.slug AS storeSlug, s.name AS storeName, s.currency AS storeCurrency
       FROM products p
      INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
      INNER JOIN mh_store_access enabled ON enabled.store_id = s.id AND enabled.is_active = 1
      WHERE p.id = CAST(? AS UNSIGNED)
        AND p.is_active = 1
      LIMIT 1`,
    [productId],
    'products.byId'
  );
  return rows[0] ?? null;
}

/**
 * Up to `limit` related products, same category first. storeId / tenantId / category come
 * from the already-loaded product row (which was joined to its store), never from the client.
 * Two bounded queries replace one ORDER BY (category <=> ?) over the whole store.
 */
async function findRelated({ storeId, tenantId, productId, category, limit }) {
  const base = `
    SELECT ${PRODUCT_COLUMNS}
      FROM products p
     WHERE p.store_id = CAST(? AS UNSIGNED)
       AND p.tenant_id = ?
       AND p.is_active = 1
       AND p.id <> CAST(? AS UNSIGNED)`;

  const sameCategory = await query(
    `${base}
       AND p.category <=> ?
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT ?`,
    [storeId, tenantId, productId, category, limit],
    'products.related.sameCategory'
  );
  if (sameCategory.length >= limit) return sameCategory;

  const others = await query(
    `${base}
       AND NOT (p.category <=> ?)
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT ?`,
    [storeId, tenantId, productId, category, limit - sameCategory.length],
    'products.related.otherCategories'
  );
  return [...sameCategory, ...others];
}

// Resolve Redis cart labels in a single scoped query. Prices here are informational.
async function findCartProducts(store, ids) {
  const placeholders = ids.map(() => 'CAST(? AS UNSIGNED)').join(', ');
  return query(
    `SELECT ${PRODUCT_COLUMNS} FROM products p
       WHERE p.store_id = ? AND p.tenant_id = ? AND p.is_active = 1
         AND p.id IN (${placeholders})`,
    [store.id, store.tenantId, ...ids], 'products.cartLabels'
  );
}

module.exports = { findCartProducts, findActiveByStore, findActiveById, findRelated };
