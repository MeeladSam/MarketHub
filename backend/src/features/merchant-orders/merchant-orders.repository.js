const pool = require('../../config/database');

async function list({ tenantId, storeId }, { status, limit, offset }) {
    const statusFilter = status ? ' AND status = ?' : '';
    const scope = status ? [tenantId, storeId, status] : [tenantId, storeId];
    const [rows] = await pool.execute(
        `SELECT id, order_number, status, currency, total, item_count, created_at
         FROM orders WHERE tenant_id = ? AND store_id = ?${statusFilter}
         ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
        [...scope, limit + 1, offset]
    );
    return { orders: rows.slice(0, limit), hasMore: rows.length > limit };
}

async function details({ tenantId, storeId }, id) {
    const [rows] = await pool.execute(
        `SELECT o.id, o.order_number, o.status, o.currency, o.subtotal, o.shipping_fee,
                o.discount, o.total, o.item_count, o.shipping_city, o.shipping_country,
                o.created_at, o.updated_at, c.first_name, c.last_name,
                oi.id AS line_id, oi.product_id, p.title, oi.quantity, oi.unit_price, oi.line_total
         FROM orders o
         JOIN customers c ON c.id = o.customer_id AND c.tenant_id = o.tenant_id AND c.store_id = o.store_id
         LEFT JOIN order_items oi ON oi.order_id = o.id AND oi.tenant_id = o.tenant_id
         LEFT JOIN products p ON p.id = oi.product_id AND p.tenant_id = o.tenant_id AND p.store_id = o.store_id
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
    return { ...order, items };
}

async function changeStatus({ tenantId, storeId }, id, from, to) {
    const [result] = await pool.execute(
        `UPDATE orders SET status = ?, updated_at = NOW()
         WHERE tenant_id = ? AND store_id = ? AND id = ? AND status = ?`,
        [to, tenantId, storeId, id, from]
    );
    return result.affectedRows === 1;
}

module.exports = { list, details, changeStatus };
