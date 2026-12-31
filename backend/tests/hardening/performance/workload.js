const assert = require('node:assert/strict');
const pool = require('../../../src/config/database');
const checkout = require('../../../src/features/checkout/checkout.repository');
const customer = require('../../../src/features/customer-orders/orders.repository');
const merchant = require('../../../src/features/merchant-orders/merchant-orders.repository');
const payments = require('../../../src/features/payments/payment.repository');
const { mutateStock } = require('../../../src/features/inventory/stock-mutation');

const scopes = [
    { name: 'large', tenantId: 801, storeId: 811, customerId: 8101, productId: 81011 },
    { name: 'medium', tenantId: 801, storeId: 812, customerId: 8201, productId: 81012 },
    { name: 'small', tenantId: 802, storeId: 813, customerId: 8301, productId: 81013 }
];
const writer = { ...scopes[0], productId: 81014 };
const date = '2024-01-01 00:00:00';
const orderColumns = `(id, tenant_id, store_id, customer_id, order_number, status, channel, currency,
    subtotal, total, item_count, shipping_city, shipping_country, created_at, updated_at)`;

async function seed(connection, size) {
    for (const table of ['tenants', 'orders', 'order_items', 'payments', 'checkout_requests']) {
        const [[row]] = await connection.query(`SELECT EXISTS(SELECT 1 FROM ${table}) AS occupied`);
        assert.equal(Number(row.occupied), 0, `Benchmark requires a fresh migrated lab (${table})`);
    }
    await connection.query('INSERT INTO tenants (id, name, country_code, created_at) VALUES ?', [[
        [801, 'Performance tenant A', 'PS', date], [802, 'Performance tenant B', 'PS', date]
    ]]);
    await connection.query('INSERT INTO stores (id, tenant_id, name, slug, currency, created_at) VALUES ?', [
        scopes.map(({ name, tenantId, storeId }) => [storeId, tenantId, `Performance ${name}`, name, 'SAR', date])
    ]);
    await connection.query(`INSERT INTO customers (id, tenant_id, store_id, email, first_name, last_name, country_code, created_at)
        VALUES ?`, [scopes.flatMap(({ tenantId, storeId, customerId }) => Array.from({ length: 16 }, (_, index) => {
        const id = customerId + index;
        return [id, tenantId, storeId, `${id}@benchmark.invalid`, 'Bench', 'Customer', 'PS', date];
    }))]);
    await connection.query(`INSERT INTO products (id, tenant_id, store_id, sku, title, category, price, stock_qty, created_at)
        VALUES ?`, [[...scopes, writer].map(({ tenantId, storeId, productId }) =>
        [productId, tenantId, storeId, `BENCH-${productId}`, `Product ${productId}`, 'benchmark', '7.25', 500, date])]);

    const points = new Map();
    for (let start = 0; start < size; start += 500) {
        const orders = [];
        const items = [];
        const paymentRows = [];
        for (let offset = start; offset < Math.min(start + 500, size); offset++) {
            const distribution = (offset * 31) % 100;
            const scope = scopes[distribution < 82 ? 0 : distribution < 97 ? 1 : 2];
            const { tenantId, storeId, customerId, productId } = scope;
            const id = 10000 + offset;
            const owner = Math.floor(offset / 100) % 5 === 0 ? customerId : customerId + 1 + Math.floor(offset / 7) % 15;
            const created = new Date(Date.UTC(2024, 0, 1) + 1000 * Math.floor(offset / 6))
                .toISOString().slice(0, 19).replace('T', ' ');
            const state = Math.floor(offset / 3) % 20;
            const managed = offset % 3 === 0;
            const status = state === 0 ? 'delivered' : state < 12 ? 'pending' : managed ? 'processing' : 'paid';
            orders.push([id, tenantId, storeId, owner, `PERF-${id}`, status, 'web', 'SAR', '7.25', '7.25', 1, 'Nablus', 'PS', created, created]);
            items.push([tenantId, id, productId, 1, '7.25', '7.25']);
            if (managed) {
                paymentRows.push([tenantId, id, 'cod', status === 'delivered' ? 'captured' : 'unpaid',
                    '7.25', 'SAR', created, id]);
            } else {
                if (offset % 7 === 0) paymentRows.push([tenantId, id, 'card', 'failed', '7.25', 'SAR', created, null]);
                paymentRows.push([tenantId, id, 'card', 'captured', '7.25', 'SAR', created, null]);
            }
            if (owner === customerId) points.set(`${scope.name}-${managed ? 'managed' : 'legacy'}`, id);
        }
        await connection.beginTransaction();
        try {
            await connection.query(`INSERT INTO orders ${orderColumns} VALUES ?`, [orders]);
            await connection.query(`INSERT INTO order_items (tenant_id, order_id, product_id, quantity, unit_price, line_total)
                VALUES ?`, [items]);
            await connection.query(`INSERT INTO payments (tenant_id, order_id, provider, status, amount, currency, created_at, checkout_order_id)
                VALUES ?`, [paymentRows]);
            await connection.commit();
        } catch (error) {
            await connection.rollback();
            throw error;
        }
    }
    for (const scope of scopes) {
        await mutateSeed(connection, scope);
    }
    const requestKey = 'benchmark-seed-receipt';
    const receiptOrder = points.get('large-managed');
    assert.ok(receiptOrder && points.get('large-legacy'), 'Seed must cover both payment lookup branches');
    await connection.execute(`INSERT INTO checkout_requests
        (tenant_id, store_id, customer_id, request_key, request_hash, order_id, response_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)`, [writer.tenantId, writer.storeId, writer.customerId, requestKey,
        'a'.repeat(64), receiptOrder, JSON.stringify({ orderId: receiptOrder })]);
    return { points, requestKey };
}

async function mutateSeed(connection, scope) {
    await connection.beginTransaction();
    try {
        await mutateStock(connection, { ...scope, quantityChange: 5, reason: 'Performance seed' });
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    }
}

async function captureQueries({ points, requestKey }, size) {
    const queries = [];
    const originalExecute = pool.execute;
    let statement;
    async function fakeExecute(sql, params) {
        assert.equal(statement, undefined, 'Expected a single read statement per benchmark case');
        statement = { sql: sql.trim(), params };
        return [[]];
    }
    async function add(name, fn, explainOnly = false) {
        statement = undefined;
        await fn();
        assert.match(statement.sql, /^SELECT\b/i);
        assert.equal(/\bFOR (UPDATE|SHARE)\b/i.test(statement.sql), explainOnly, 'Locking reads are only explained');
        queries.push({ name, ...statement, explainOnly });
    }
    const fake = { execute: fakeExecute, query: fakeExecute };
    pool.execute = fakeExecute;
    try {
        for (const scope of scopes) {
            const { name, tenantId, storeId, customerId } = scope;
            const deep = Math.max(40, Math.floor(size / 80));
            await add(`merchant-${name}-first`, () => merchant.list(scope, { limit: 20, offset: 0 }));
            await add(`merchant-${name}-delivered`, () => merchant.list(scope, { status: 'delivered', limit: 20, offset: 0 }));
            await add(`merchant-${name}-deep`, () => merchant.list(scope, { limit: 20, offset: deep }));
            await add(`customer-${name}-first`, () => customer.getCustomerOrders(tenantId, storeId, customerId, 1, 20));
            await add(`customer-${name}-paid`, () => customer.getCustomerOrders(tenantId, storeId, customerId, 1, 20, 'paid'));
            await add(`customer-${name}-deep`, () => customer.getCustomerOrders(tenantId, storeId, customerId, 1 + Math.floor(deep / 20), 20));
        }
        const [scope] = scopes;
        const { tenantId, storeId, customerId, productId } = scope;
        const managed = points.get('large-managed');
        const legacy = points.get('large-legacy');
        await add('customer-detail-managed', () => customer.getOrderDetails(tenantId, storeId, customerId, managed));
        await add('customer-detail-legacy', () => customer.getOrderDetails(tenantId, storeId, customerId, legacy));
        await add('merchant-detail', () => merchant.details(scope, managed));
        await add('checkout-customer', () => checkout.getCustomer(fake, tenantId, storeId, customerId));
        await add('checkout-store', () => checkout.getStore(fake, tenantId, storeId));
        await add('checkout-quote', () => checkout.getProductsForQuote(fake, tenantId, storeId, [productId, writer.productId]));
        await add('checkout-product-lock', () => checkout.lockProduct(fake, tenantId, storeId, productId), true);
        await add('merchant-order-lock', () => merchant.lockOrder(fake, scope, managed), true);
        await add('payment-lock', () => payments.lockCheckoutPayment(fake, tenantId, managed), true);
        await add('checkout-replay', () => checkout.findRequest(scope, requestKey));
        await add('inventory-product-lock', () => assert.rejects(mutateStock(fake, { ...scope, quantityChange: -1,
            reason: 'capture plan' }), { statusCode: 404 }), true);
        // Exact movement-list SQL from feature/stock-mutation-contract at 83ba89e.
        await add('inventory-movements', () => fakeExecute(`SELECT m.id, m.product_id, p.title AS product_title,
            p.sku, m.movement_type, m.quantity_change, m.quantity_before, m.quantity_after,
            m.reason, m.created_at FROM inventory_movements m JOIN products p ON p.id = m.product_id
            WHERE m.tenant_id = ? AND m.store_id = ? AND m.product_id = ?
            ORDER BY m.created_at DESC, m.id DESC LIMIT 100`, [tenantId, storeId, productId]));
    } finally {
        pool.execute = originalExecute;
    }
    return queries;
}

module.exports = { captureQueries, seed, writer };
