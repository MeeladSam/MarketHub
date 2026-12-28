const pool = require('../../config/database');
const { PAYMENT_COLUMNS, PAYMENT_JOIN, withPayment } = require('../payments/payment.repository');

async function getCustomerOrders(tenantId, storeId, customerId, page, limit, status) {
    const statusFilter = status ? ' AND status = ?' : '';
    const params = status ? [tenantId, storeId, customerId, status] : [tenantId, storeId, customerId];
    const [rows] = await pool.execute(
        `SELECT o.*, ${PAYMENT_COLUMNS}
         FROM (
            SELECT id, tenant_id, order_number, status, total, currency, item_count, created_at
            FROM orders WHERE tenant_id = ? AND store_id = ? AND customer_id = ?${statusFilter}
            ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?
         ) o
         ${PAYMENT_JOIN}
         ORDER BY o.created_at DESC, o.id DESC`,
        [...params, limit + 1, (page - 1) * limit]
    );
    return { orders: rows.slice(0, limit).map(({ tenant_id, ...row }) => withPayment(row)), page, limit, hasMore: rows.length > limit };
}

async function getOrderDetails(tenantId, storeId, customerId, orderId) {
    const [rows] = await pool.execute(
        `SELECT o.id, o.order_number, o.status, o.currency, o.subtotal, o.shipping_fee,
                o.discount, o.total, o.item_count, o.shipping_city, o.shipping_country,
                o.created_at, o.updated_at, oi.id AS line_id, product.title, product.sku,
                oi.quantity, oi.unit_price, oi.line_total, ${PAYMENT_COLUMNS}
         FROM orders o
         ${PAYMENT_JOIN}
         LEFT JOIN order_items oi ON oi.order_id = o.id AND oi.tenant_id = o.tenant_id
         LEFT JOIN products product ON product.id = oi.product_id AND product.tenant_id = o.tenant_id AND product.store_id = o.store_id
         WHERE o.tenant_id = ? AND o.store_id = ? AND o.customer_id = ? AND o.id = ?
         ORDER BY oi.id`,
        [tenantId, storeId, customerId, orderId]
    );
    if (rows.length === 0) return null;
    const items = [];
    let order;
    for (const { line_id, title, sku, quantity, unit_price, line_total, ...header } of rows) {
        order = header;
        if (line_id !== null && title !== null) items.push({ title, sku, quantity, unit_price, line_total });
    }
    return { ...withPayment(order), items };
}

module.exports = { getCustomerOrders, getOrderDetails };
