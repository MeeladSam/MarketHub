
'use strict';

const pool = require('../config/database');

async function findById(storeId) {
  const [rows] = await pool.execute(
    `SELECT
       CAST(id AS CHAR) AS id,
       tenant_id AS tenantId,
       currency
     FROM stores
     WHERE id = CAST(? AS UNSIGNED)
     LIMIT 1`,
    [storeId]
  );

  return rows[0] ?? null;
}

module.exports = { findById };
