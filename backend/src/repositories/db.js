'use strict';

const database = require('../config/database');

/**
 * The only file that touches config/database.js. Accepts either
 *   module.exports = pool            or      module.exports = { pool }
 * where `pool` is a mysql2/promise pool. Adjust here if your export differs.
 */
const pool = typeof database.query === 'function' ? database : database.pool;

if (!pool || typeof pool.query !== 'function') {
  throw new Error(
    'config/database.js must export a mysql2/promise pool (module.exports = pool or { pool }).'
  );
}

function slowQueryThresholdMs() {
  const value = Number(process.env.SLOW_QUERY_MS);
  return Number.isFinite(value) && value > 0 ? value : 200;
}

/**
 * Runs a parameterized query and returns the rows. `label` names the query in the
 * slow-query warning. Parameters are never logged.
 */
async function query(sql, params = [], label = 'query') {
  const start = process.hrtime.bigint();
  try {
    const [rows] = await pool.query(sql, params);
    return rows;
  } finally {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const threshold = slowQueryThresholdMs();
    if (ms >= threshold) {
      console.warn(`[slow-query] ${label} took ${ms.toFixed(1)}ms (threshold ${threshold}ms)`);
    }
  }
}

/** Used by server.js to verify MySQL connectivity before accepting traffic. */
async function ping() {
  await pool.query('SELECT 1');
}

async function close() {
  await pool.end();
}

module.exports = { query, ping, close };
