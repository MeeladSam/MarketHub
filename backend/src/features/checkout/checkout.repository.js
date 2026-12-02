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

async function decreaseStock(
    connection, tenantId, storeId, productId, quantity
) {
    const [result] = await connection.execute(
        `UPDATE products
         SET stock_qty = stock_qty - ?
         WHERE tenant_id = ?
           AND store_id = ?
           AND id = ?
           AND stock_qty >= ?`,
        [quantity, tenantId, storeId, productId, quantity]
    );

    return result.affectedRows === 1;
}

module.exports = {
    getConnection,
    getCustomer,
    lockProduct,
    createOrder,
    createOrderItem,
    decreaseStock
};