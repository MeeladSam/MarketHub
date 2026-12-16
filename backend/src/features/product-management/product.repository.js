
const { runTransaction } = require('../../config/run-transaction');
const pool = require('../../config/database');
const { mutateStock } = require('../inventory/stock-mutation');

// Retrieve products belonging to a specific tenant and store
async function getProducts(tenantId, storeId, beforeId = null) {
  const indexHint = process.env.PRODUCT_INDEX_ENABLED === 'true'
    ? 'FORCE INDEX (idx_products_tenant_store_id)'
    : '';

  const [rows] = await pool.query(
    `SELECT
       id, tenant_id, store_id, sku, title,
       category, price, stock_qty, is_active, created_at
     FROM products ${indexHint}
     WHERE tenant_id = ? AND store_id = ? ${beforeId ? "AND id < ?" : ""}
     ORDER BY id DESC
     LIMIT 50`,
    beforeId ? [tenantId, storeId, beforeId] : [tenantId, storeId]
  );

  return rows;
}

// Verify that the store belongs to the tenant
async function storeBelongsToTenant(tenantId, storeId) {
  const [rows] = await pool.query(
    `SELECT id
     FROM stores
     WHERE id = ? AND tenant_id = ?
     LIMIT 1`,
    [storeId, tenantId]
  );

  return rows.length > 0;
}

// Insert a new product
async function createProduct(product) {
  const {
    tenantId, storeId, sku, title,
    category, price, stockQty, isActive
  } = product;

  return runTransaction(() => pool.getConnection(), async connection => {
    const [result] = await connection.query(
      `INSERT INTO products
       (tenant_id, store_id, sku, title, category,
        price, stock_qty, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, NOW())`,
      [tenantId, storeId, sku, title,
       category, price, isActive]
    );

    if (stockQty > 0) {
      await mutateStock(connection, {
        tenantId,
        storeId,
        productId: result.insertId,
        quantityChange: stockQty,
        reason: 'Initial product stock'
      });
    }

    return result.insertId;
  });
}

// Find a product belonging to a specific tenant and store
async function getProductById(tenantId, storeId, productId) {
  const [rows] = await pool.query(
    `SELECT id
     FROM products
     WHERE id = ? AND tenant_id = ? AND store_id = ?
     LIMIT 1`,
    [productId, tenantId, storeId]
  );

  return rows[0] || null;
}

// Update an existing product
async function updateProduct(product) {
  const {
    tenantId, storeId, productId,
    sku, title, category, price, isActive
  } = product;

  const [result] = await pool.query(
    `UPDATE products
     SET sku = ?,
         title = ?,
         category = ?,
         price = ?,
         is_active = COALESCE(?, is_active)
     WHERE id = ?
       AND tenant_id = ?
       AND store_id = ?`,
    [
      sku, title, category, price, isActive,
      productId, tenantId, storeId
    ]
  );

  return result.affectedRows;
}

async function deleteProduct(tenantId, storeId, productId) {
  const [result] = await pool.query(
    `UPDATE products
     SET is_active = 0
     WHERE id = ? AND tenant_id = ? AND store_id = ?`,
    [productId, tenantId, storeId]
  );

  return result.affectedRows;
}

async function inventorySummary({ tenantId, storeId }) {
  const [[summary]] = await pool.execute(
    `SELECT COUNT(*) AS totalProducts, COALESCE(SUM(stock_qty),0) AS totalUnits,
            COUNT(CASE WHEN stock_qty BETWEEN 1 AND 10 THEN 1 END) AS lowStock,
            COUNT(CASE WHEN stock_qty = 0 THEN 1 END) AS outOfStock
     FROM products WHERE tenant_id = ? AND store_id = ?`, [tenantId, storeId]);
  return summary;
}

async function recentMovements({ tenantId, storeId }) {
  const [rows] = await pool.execute(
    `SELECT m.id, m.product_id, p.title AS product_title, p.sku, m.movement_type,
            m.quantity_change, m.quantity_before, m.quantity_after, m.reason, m.created_at
     FROM inventory_movements m JOIN products p ON p.id = m.product_id
       AND p.tenant_id = m.tenant_id AND p.store_id = m.store_id
     WHERE m.tenant_id = ? AND m.store_id = ?
     ORDER BY m.created_at DESC, m.id DESC LIMIT 100`, [tenantId, storeId]);
  return rows;
}

module.exports = {
  inventorySummary,
  recentMovements,
  getProducts,
  storeBelongsToTenant,
  createProduct,
  getProductById,
  deleteProduct,
  updateProduct
};
