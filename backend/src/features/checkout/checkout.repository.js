const pool = require('../../config/database');

async function getConnection() {
    return pool.getConnection();
}

async function getCustomer(
    connection, tenantId, storeId, customerId
) {
    const [rows] = await connection.execute(
        `SELECT id
         FROM customers
         WHERE tenant_id = ?
           AND store_id = ?
           AND id = ?`,
        [tenantId, storeId, customerId]
    );

    return rows[0] || null;
}

async function lockProduct(
    connection, tenantId, storeId, productId
) {
    const [rows] = await connection.execute(
        `SELECT id, title, price, stock_qty, is_active
         FROM products
         WHERE tenant_id = ?
           AND store_id = ?
           AND id = ?
         FOR UPDATE`,
        [tenantId, storeId, productId]
    );

    return rows[0] || null;
}

async function createOrder(connection, order) {
    const [result] = await connection.execute(
        `INSERT INTO orders (
            tenant_id, store_id, customer_id,
            order_number, status, channel,
            currency, subtotal, shipping_fee,
            discount, total, item_count,
            shipping_city, shipping_country,
            created_at, updated_at
        )
        VALUES (
            ?, ?, ?, ?, 'pending', 'web',
            ?, ?, 0, 0, ?, ?, ?, ?, NOW(), NOW()
        )`,
        [
            order.tenantId,
            order.storeId,
            order.customerId,
            order.orderNumber,
            order.currency,
            order.subtotal,
            order.total,
            order.itemCount,
            order.shippingCity,
            order.shippingCountry
        ]
    );

    // mysql2 preserves unsafe BIGINT values as strings with supportBigNumbers.
    // A generated ID outside the commerce contract must roll back this order.
    if (!Number.isSafeInteger(result.insertId) || result.insertId <= 0) {
        throw Object.assign(new Error('Order ID exceeds the supported commerce range'), { statusCode: 409 });
    }
    return result.insertId;
}

async function createOrderItem(connection, item) {
    await connection.execute(
        `INSERT INTO order_items (
            tenant_id, order_id, product_id,
            quantity, unit_price, line_total
        )
        VALUES (?, ?, ?, ?, ?, ?)`,
        [
            item.tenantId,
            item.orderId,
            item.productId,
            item.quantity,
            item.unitPrice,
            item.lineTotal
        ]
    );
}

async function getStore(connection, tenantId, storeId, lockCurrency = false) {
    const [rows] = await connection.execute(
        'SELECT currency FROM stores WHERE tenant_id = ? AND id = ?' + (lockCurrency ? ' FOR SHARE' : ''),
        [tenantId, storeId]
    );

    return rows[0] || null;
}

async function claimRequest(connection, scope, request) {
    const values = [scope.tenantId, scope.storeId, scope.customerId, request.key];
    await connection.execute(
        `INSERT INTO checkout_requests (tenant_id, store_id, customer_id, request_key, request_hash)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE request_key = checkout_requests.request_key`,
        [...values, request.hash]
    );

    const [rows] = await connection.execute(
        `SELECT request_hash, response_json FROM checkout_requests
         WHERE tenant_id = ? AND store_id = ? AND customer_id = ? AND request_key = ?
         FOR UPDATE`,
        values
    );

    return rows[0];
}

async function completeRequest(connection, scope, request, result) {
    await connection.execute(
        `UPDATE checkout_requests SET order_id = ?, response_json = ?
         WHERE tenant_id = ? AND store_id = ? AND customer_id = ? AND request_key = ?`,
        [result.orderId, JSON.stringify(result), scope.tenantId, scope.storeId, scope.customerId, request.key]
    );
}

async function getProductsForQuote(connection, tenantId, storeId, productIds) {
    const placeholders = productIds.map(() => '?').join(', ');
    const [rows] = await connection.execute(
        `SELECT id, title, price, stock_qty, is_active FROM products
         WHERE tenant_id = ? AND store_id = ? AND id IN (${placeholders})`,
        [tenantId, storeId, ...productIds]
    );

    return rows;
}

async function findRequest(scope, key) {
    const [rows] = await pool.execute(
        `SELECT request_hash, response_json FROM checkout_requests
         WHERE tenant_id = ? AND store_id = ? AND customer_id = ? AND request_key = ?`,
        [scope.tenantId, scope.storeId, scope.customerId, key]
    );
    return rows[0] || null;
}

module.exports = {
    findRequest,
    getStore,
    claimRequest,
    completeRequest,
    getProductsForQuote,
    getConnection,
    getCustomer,
    lockProduct,
    createOrder,
    createOrderItem
};
