const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { openLab } = require('../environment/lab-guard');

test('invalid checkout cases preserve stock, receipts and leased connections', async (suite) => {
    const lab = await openLab();
    process.env.CHECKOUT_IDEMPOTENCY_ENABLED = 'true';
    const pool = require('../../../src/config/database');
    const checkout = require('../../../src/features/checkout/checkout.service');
    const repository = require('../../../src/features/checkout/checkout.repository');
    const acquire = repository.getConnection;
    let acquired = 0;
    let released = 0;
    repository.getConnection = async () => {
        const connection = await acquire();
        const release = connection.release;
        acquired++;
        connection.release = function () {
            released++;
            connection.release = release;
            return release.call(connection);
        };
        return connection;
    };
    suite.after(async () => {
        repository.getConnection = acquire;
        await pool.end();
        await lab.end();
    });
    const [foreignStore] = await lab.execute(
        "INSERT INTO stores (tenant_id, name, slug, currency, created_at) VALUES (1, 'Independent fixture store', ?, 'SAR', NOW())",
        [randomUUID()]
    );
    const variants = {};
    for (const [label, store, tenant, stock, active] of [
        ['active', 1, 1, 3, 1], ['inactive', 1, 1, 3, 0],
        ['wrongStore', foreignStore.insertId, 1, 3, 1], ['wrongTenant', 2, 2, 3, 1],
    ]) {
        const [row] = await lab.execute(`INSERT INTO products
            (tenant_id, store_id, sku, title, category, price, stock_qty, is_active, created_at)
            VALUES (?, ?, ?, 'Synthetic checkout guard', 'test', 2.31, ?, ?, NOW())`,
        [tenant, store, randomUUID(), stock, active]);
        variants[label] = row.insertId;
    }
    const order = { tenantId: 1, storeId: 1, customerId: 1, shippingCity: 'Nablus', shippingCountry: 'PS',
        payment: { method: 'cod' } };
    const place = (productId, quantity) => checkout.placeOrder({ ...order, items: [{ productId, quantity }] }, randomUUID());
    async function state() {
        const [[counts]] = await lab.execute(`SELECT
            (SELECT COUNT(*) FROM orders) AS orders, (SELECT COUNT(*) FROM order_items) AS items,
            (SELECT COUNT(*) FROM payments) AS payments, (SELECT COUNT(*) FROM inventory_movements) AS moves,
            (SELECT COUNT(*) FROM product_sync_outbox) AS outbox, (SELECT COUNT(*) FROM checkout_requests) AS receipts,
            (SELECT stock_qty FROM products WHERE id = ?) AS stock`, [variants.active]);
        return counts;
    }
    const initial = await state();
    for (const quantity of [0, -1, 1.5, '1', 65536]) {
        await assert.rejects(place(variants.active, quantity), { statusCode: 400 });
    }
    assert.equal(acquired, 0, 'Cart shape is rejected before borrowing an SQL connection');
    for (const productId of [Number.MAX_SAFE_INTEGER, variants.inactive, variants.wrongStore, variants.wrongTenant]) {
        await assert.rejects(place(productId, 1), { statusCode: 409 });
    }
    await assert.rejects(place(variants.active, 4), { statusCode: 409 });
    assert.deepEqual(await state(), initial);
    assert.equal(acquired, 5);
    assert.equal(released, acquired);
    const receipt = await place(variants.active, 1);
    assert.equal(receipt.total, '2.31');
    assert.deepEqual(await state(), { orders: initial.orders + 1, items: initial.items + 1,
        payments: initial.payments + 1, moves: initial.moves + 1, outbox: initial.outbox + 1, receipts: initial.receipts + 1,
        stock: initial.stock - 1 });
    assert.equal(acquired, 6);
    assert.equal(released, acquired);
});
