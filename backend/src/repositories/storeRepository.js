'use strict';

const { query } = require('./db');
const { escapeLike } = require('../utils/validators');

/**
 * Store list. `tenantId` (optional) comes from the Auth/Tenant middleware scope.
 * NOTE: name LIKE '%term%' cannot use an index (leading wildcard). That is acceptable only
 * because `stores` is small compared with `products`. Real search belongs to the Search feature.
 */
async function findAll({ q, tenantId, limit, offset }) {
  const where = [];
  const params = [];

  if (tenantId !== null && tenantId !== undefined) {
    where.push('s.tenant_id = ?');
    params.push(tenantId);
  }
  if (q) {
    const like = `%${escapeLike(q)}%`;
    where.push("(s.name LIKE ? ESCAPE '!' OR s.slug LIKE ? ESCAPE '!')");
    params.push(like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const rows = await query(
    `SELECT CAST(s.id AS CHAR) AS id, s.slug, s.name, s.currency, s.created_at AS createdAt
       FROM stores s
       ${whereSql}
      ORDER BY s.name ASC, s.id ASC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    'stores.list'
  );

  const [{ total }] = await query(
    `SELECT COUNT(*) AS total FROM stores s ${whereSql}`,
    params,
    'stores.count'
  );

  return { rows, total: Number(total) };
}

/** Includes tenantId for server-side isolation. It is never serialized. */
async function findBySlug(slug) {
  const rows = await query(
    `SELECT CAST(s.id AS CHAR) AS id, s.tenant_id AS tenantId, s.slug, s.name, s.currency,
            s.created_at AS createdAt
       FROM stores s
      WHERE s.slug = ?
      LIMIT 1`,
    [slug],
    'stores.bySlug'
  );
  return rows[0] ?? null;
}

async function findById(storeId) {
  const rows = await query(
    `SELECT CAST(s.id AS CHAR) AS id, s.tenant_id AS tenantId, s.slug, s.name, s.currency,
            s.created_at AS createdAt
       FROM stores s
      WHERE s.id = CAST(? AS UNSIGNED)
      LIMIT 1`,
    [storeId],
    'stores.byId'
  );
  return rows[0] ?? null;
}

/**
 * Active product counts for ONLY the given stores (one grouped query per page of stores,
 * not one count per row). Returns Map<storeId string, count>.
 * This is the most likely slow query on a very large catalog: measure it, and if needed
 * ask the Orders/Inventory owner for a maintained counter instead of counting live.
 */
async function countActiveProducts(storeIds) {
  if (!storeIds.length) return new Map();

  const rows = await query(
    `SELECT p.store_id AS storeId, COUNT(*) AS productCount
       FROM products p
      INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
      WHERE p.store_id IN (?)
        AND p.is_active = 1
      GROUP BY p.store_id`,
    [storeIds],
    'stores.productCounts'
  );
  return new Map(rows.map((row) => [String(row.storeId), Number(row.productCount)]));
}

/** Opt-in (?include=categories): scans a store's active products, so it is not on the default path. */
async function findCategories(storeId, tenantId) {
  const rows = await query(
    `SELECT DISTINCT p.category
       FROM products p
      WHERE p.store_id = CAST(? AS UNSIGNED)
        AND p.tenant_id = ?
        AND p.is_active = 1
        AND p.category IS NOT NULL
      ORDER BY p.category ASC`,
    [storeId, tenantId],
    'stores.categories'
  );
  return rows.map((row) => row.category);
}

module.exports = { findAll, findBySlug, findById, countActiveProducts, findCategories };