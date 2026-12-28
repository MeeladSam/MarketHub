const pool = require('../../config/database');
const { PAYMENT_COLUMNS, PAYMENT_JOIN, withPayment } = require('../payments/payment.repository');

async function list({ tenantId, storeId }, { status, limit, offset }) {
    const statusFilter = status ? ' AND status = ?' : '';
    const scope = status ? [tenantId, storeId, status] : [tenantId, storeId];
    const [rows] = await pool.execute(
        `SELECT o.*, ${PAYMENT_COLUMNS}
         FROM (
            SELECT id, tenant_id, order_number, status, total, currency, item_count, created_at
            FROM orders WHERE tenant_id = ? AND store_id = ?${statusFilter}
            ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?
         ) o
         ${PAYMENT_JOIN}
         ORDER BY o.created_at DESC, o.id DESC`,
        [...scope, limit + 1, offset]
    );
    return { orders: rows.slice(0, limit).map(({ tenant_id, ...row }) => withPayment(row)), hasMore: rows.length > limit };
}

async function details({ tenantId, storeId }, id) {
    const [rows] = await pool.execute(
        `SELECT o.id, o.order_number, o.status, o.currency, o.subtotal, o.shipping_fee,
                o.discount, o.total, o.item_count, o.shipping_city, o.shipping_country,
                o.created_at, o.updated_at, c.first_name, c.last_name,
                oi.id AS line_id, oi.product_id, product.title, oi.quantity, oi.unit_price, oi.line_total,
                ${PAYMENT_COLUMNS}
         FROM orders o
         JOIN customers c ON c.id = o.customer_id AND c.tenant_id = o.tenant_id AND c.store_id = o.store_id
         ${PAYMENT_JOIN}
         LEFT JOIN order_items oi ON oi.order_id = o.id AND oi.tenant_id = o.tenant_id
         LEFT JOIN products product ON product.id = oi.product_id AND product.tenant_id = o.tenant_id AND product.store_id = o.store_id
         WHERE o.tenant_id = ? AND o.store_id = ? AND o.id = ?
         ORDER BY oi.id`,
        [tenantId, storeId, id]
    );
    if (rows.length === 0) return null;
    const items = [];
    let order;
    for (const { line_id, product_id, title, quantity, unit_price, line_total, ...header } of rows) {
        order = header;
        if (line_id !== null && title !== null) items.push({ product_id, title, quantity, unit_price, line_total });
    }
    return { ...withPayment(order), items };
}

async function lockOrder(connection, { tenantId, storeId }, id) {
    const [rows] = await connection.execute(
        `SELECT status, total, currency FROM orders
         WHERE id = ? AND tenant_id = ? AND store_id = ? FOR UPDATE`,
        [id, tenantId, storeId]
    );
    return rows[0] || null;
}

async function updateStatus(connection, { tenantId, storeId }, id, from, to) {
    const [result] = await connection.execute(
        `UPDATE orders SET status = ?, updated_at = NOW()
         WHERE tenant_id = ? AND store_id = ? AND id = ? AND status = ?`,
        [to, tenantId, storeId, id, from]
    );
    return result.affectedRows === 1;
}

module.exports = { list, details, lockOrder, updateStatus, getConnection: () => pool.getConnection() };
