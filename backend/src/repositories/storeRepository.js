'use strict';

const { query } = require('./db');
const { escapeLike } = require('../utils/validators');

/**
 * Store list. `tenantId` (optional) comes from the Auth/Tenant middleware scope.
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
       FROM stores s INNER JOIN mh_store_access enabled ON enabled.store_id = s.id AND enabled.is_active = 1
       ${whereSql}
      ORDER BY s.name ASC, s.id ASC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
    'stores.list'
  );

  const [{ total }] = await query(
    `SELECT COUNT(*) AS total FROM stores s INNER JOIN mh_store_access enabled ON enabled.store_id = s.id AND enabled.is_active = 1 ${whereSql}`,
    params,
    'stores.count'
  );

  return { rows, total: Number(total) };
}

/** Marketplace-wide counts, respecting the optional server-side tenant scope. */
async function getMarketplaceStats(tenantId = null) {
  const storeWhere = tenantId !== null && tenantId !== undefined
    ? 'WHERE s.tenant_id = ?'
    : '';

  const productWhere = tenantId !== null && tenantId !== undefined
    ? 'WHERE p.is_active = 1 AND s.tenant_id = ?'
    : 'WHERE p.is_active = 1';

  const storeParams = tenantId !== null && tenantId !== undefined
    ? [tenantId]
    : [];

  const productParams = tenantId !== null && tenantId !== undefined
    ? [tenantId]
    : [];

  const [storeRows, productRows] = await Promise.all([
    query(
      `SELECT COUNT(*) AS storeCount
         FROM stores s INNER JOIN mh_store_access enabled ON enabled.store_id = s.id AND enabled.is_active = 1
         ${storeWhere}`,
      storeParams,
      'stores.marketplaceCount'
    ),
    query(
      `SELECT COUNT(*) AS productCount
         FROM products p
         INNER JOIN stores s
           ON s.id = p.store_id
          AND s.tenant_id = p.tenant_id
         INNER JOIN mh_store_access enabled ON enabled.store_id = s.id AND enabled.is_active = 1
         ${productWhere}`,
      productParams,
      'stores.marketplaceProductCount'
    ),
  ]);

  return {
    storeCount: Number(storeRows[0].storeCount),
    productCount: Number(productRows[0].productCount),
  };
}

/** Includes tenantId for server-side isolation. It is never serialized. */
async function findBySlug(slug) {
  const rows = await query(
    `SELECT CAST(s.id AS CHAR) AS id, s.tenant_id AS tenantId, s.slug, s.name, s.currency,
            s.created_at AS createdAt
       FROM stores s INNER JOIN mh_store_access enabled ON enabled.store_id = s.id AND enabled.is_active = 1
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
       FROM stores s INNER JOIN mh_store_access enabled ON enabled.store_id = s.id AND enabled.is_active = 1
      WHERE s.id = CAST(? AS UNSIGNED)
      LIMIT 1`,
    [storeId],
    'stores.byId'
  );

  return rows[0] ?? null;
}

/** Active product counts for only the given stores. */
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

/** Opt-in (?include=categories). */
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

module.exports = {
  findAll,
  findBySlug,
  findById,
  countActiveProducts,
  findCategories,
  getMarketplaceStats,
};
