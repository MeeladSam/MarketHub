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

/** Runs a parameterized query and returns the rows. */
async function query(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

/** Used by server.js to verify MySQL connectivity before accepting traffic. */
async function ping() {
  await pool.query('SELECT 1');
}

async function close() {
  await pool.end();
}

module.exports = { query, ping, close };