'use strict';

const { query } = require('./db');
const { escapeLike } = require('../utils/validators');

const PRODUCT_COUNT_SQL = `
  (SELECT COUNT(*) FROM products p
    WHERE p.store_id = s.id AND p.tenant_id = s.tenant_id AND p.is_active = 1)`;

async function findAll({ q, limit, offset }) {
  const where = [];
  const params = [];

  if (q) {
    const like = `%${escapeLike(q)}%`;
    where.push("(s.name LIKE ? ESCAPE '!' OR s.slug LIKE ? ESCAPE '!')");
    params.push(like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const rows = await query(
    `SELECT CAST(s.id AS CHAR) AS id, s.slug, s.name, s.currency,
            s.created_at AS createdAt,
            ${PRODUCT_COUNT_SQL} AS productCount
       FROM stores s
       ${whereSql}
      ORDER BY s.name ASC, s.id ASC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM stores s ${whereSql}`, params);

  return { rows, total: Number(total) };
}

/** Includes tenantId for server-side isolation. It is never serialized. */
async function findBySlug(slug) {
  const rows = await query(
    `SELECT CAST(s.id AS CHAR) AS id, s.tenant_id AS tenantId, s.slug, s.name, s.currency,
            s.created_at AS createdAt,
            ${PRODUCT_COUNT_SQL} AS productCount
       FROM stores s
      WHERE s.slug = ?
      LIMIT 1`,
    [slug]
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
    [storeId]
  );
  return rows[0] ?? null;
}

async function findCategories(storeId, tenantId) {
  const rows = await query(
    `SELECT DISTINCT p.category
       FROM products p
      WHERE p.store_id = CAST(? AS UNSIGNED)
        AND p.tenant_id = ?
        AND p.is_active = 1
        AND p.category IS NOT NULL
      ORDER BY p.category ASC`,
    [storeId, tenantId]
  );
  return rows.map((row) => row.category);
}

module.exports = { findAll, findBySlug, findById, findCategories };