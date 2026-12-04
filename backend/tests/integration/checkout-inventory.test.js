const assert = require('node:assert/strict');
const { test } = require('node:test');

test('checkout and inventory share one MySQL transaction', async (suite) => {
    assert.match(process.env.DB_NAME || '', /^markethub_test_[a-z0-9_]+$/);
    const pool = require('../../src/config/database');
    const repository = require('../../src/features/checkout/checkout.repository');
    const checkout = require('../../src/features/checkout/checkout.service');
    const { mutateStock } = require('../../src/features/inventory/stock-mutation');

    const place = (items, scope = {}) => checkout.placeOrder({
        tenantId: 1, storeId: 1, customerId: 1,
        shippingCity: 'Nablus', shippingCountry: 'PS', items, ...scope
    });
    const item = (productId, quantity = 1) => ({ productId, quantity, unitPrice: '0.01' });
    const query = async (sql, values = []) => (await pool.execute(sql, values))[0];
    const product = async (id) => (await query('SELECT stock_qty FROM products WHERE id = ?', [id]))[0].stock_qty;
    const related = async (id) => ({
        moves: await query('SELECT quantity_before, quantity_after, quantity_change, reason FROM inventory_movements WHERE product_id = ? ORDER BY id', [id]),
        events: await query('SELECT operation, status FROM product_sync_outbox WHERE product_id = ? ORDER BY id', [id]),
        items: await query('SELECT order_id, quantity, unit_price, line_total FROM order_items WHERE product_id = ?', [id])
    });
    suite.after(() => pool.end());

    await suite.test('commits authoritative prices and one movement/outbox row per product', async () => {
        const order = await place([item(102), item(101, 2)]);
        assert.equal(order.total, '16.25');
        assert.equal(await product(101), 8);
        assert.equal(await product(102), 9);
        const saved = await query('SELECT total, item_count, status FROM orders WHERE id = ?', [order.orderId]);
        assert.deepEqual(saved, [{ total: '16.25', item_count: 2, status: 'pending' }]);
        const state = await related(101);
        assert.deepEqual(state.items, [{ order_id: order.orderId, quantity: 2, unit_price: '5.25', line_total: '10.50' }]);
        assert.deepEqual(state.moves, [{ quantity_before: 10, quantity_after: 8, quantity_change: -2, reason: 'Checkout order ' + order.orderId }]);
        assert.deepEqual(state.events, [{ operation: 'UPDATE', status: 'pending' }]);
        const second = await related(102);
        assert.equal(second.moves.length, 1);
        assert.equal(second.events.length, 1);
        assert.equal(second.items.length, 1);
    });

    await suite.test('rolls back orders, items, stock, movements and outbox after a later item write fails', async () => {
        const original = repository.createOrderItem;
        const before = await query('SELECT COUNT(*) AS count FROM orders');
        repository.createOrderItem = async (connection, line) => {
            await original(connection, line);
            if (line.productId === 104) throw new Error('Integration test abort');
        };
        try {
            await assert.rejects(place([item(103), item(104)]), /Integration test abort/);
        } finally {
            repository.createOrderItem = original;
        }
        assert.deepEqual(await query('SELECT COUNT(*) AS count FROM orders'), before);
        assert.equal(await product(103), 10);
        assert.equal(await product(104), 10);
        assert.deepEqual(await related(103), { moves: [], events: [], items: [] });
        assert.deepEqual(await related(104), { moves: [], events: [], items: [] });
    });

    await suite.test('overlapping orders for the last unit produce one committed order', async () => {
        const original = repository.lockProduct;
        let firstLocked, secondAttempted, allowFirst, secondFinished = false;
        const hasFirstLock = new Promise((resolve) => { firstLocked = resolve; });
        const hasSecondAttempt = new Promise((resolve) => { secondAttempted = resolve; });
        const firstCanWrite = new Promise((resolve) => { allowFirst = resolve; });
        let attempts = 0;
        repository.lockProduct = async (...args) => {
            attempts++;
            if (attempts === 1) {
                const row = await original(...args);
                firstLocked();
                await firstCanWrite;
                return row;
            }
            secondAttempted();
            return original(...args);
        };
        try {
            const first = place([item(105)]);
            await hasFirstLock;
            const second = place([item(105)]).then(
                (value) => ({ value }),
                (error) => ({ error })
            ).finally(() => { secondFinished = true; });
            await hasSecondAttempt;
            await new Promise((resolve) => setTimeout(resolve, 40));
            assert.equal(secondFinished, false);
            allowFirst();
            await first;
            assert.equal((await second).error.statusCode, 409);
        } finally {
            allowFirst();
            repository.lockProduct = original;
        }
        assert.equal(await product(105), 0);
        const state = await related(105);
        assert.equal(state.moves.length, 1);
        assert.equal(state.events.length, 1);
        assert.equal(state.items.length, 1);
    });

    await suite.test('checkout sees a concurrent inventory adjustment on the same product', async () => {
        const connection = await pool.getConnection();
        const original = repository.lockProduct;
        let attempted;
        const attempt = new Promise((resolve) => { attempted = resolve; });
        repository.lockProduct = (...args) => {
            attempted();
            return original(...args);
        };
        let pending;
        try {
            await connection.beginTransaction();
            await mutateStock(connection, { tenantId: 1, storeId: 1, productId: 106, quantityChange: -9, reason: 'Test inventory adjustment' });
            pending = assert.rejects(place([item(106, 2)]), { statusCode: 409 });
            await attempt;
            await connection.commit();
            await pending;
        } finally {
            await connection.rollback();
            connection.release();
            repository.lockProduct = original;
        }
        assert.equal(await product(106), 1);
        const state = await related(106);
        assert.equal(state.moves.length, 1);
        assert.equal(state.events.length, 1);
        assert.equal(state.items.length, 0);
    });

    await suite.test('rejects cross-store products and cross-tenant customers without changes', async () => {
        await assert.rejects(place([item(201)]), { statusCode: 409 });
        await assert.rejects(place([item(101)], { customerId: 2 }), { statusCode: 404 });
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            await assert.rejects(mutateStock(connection, {
                tenantId: 1, storeId: 1, productId: 201, quantityChange: -1, reason: 'isolation test'
            }), { statusCode: 404 });
        } finally {
            await connection.rollback();
            connection.release();
        }
        assert.equal(await product(201), 10);
        assert.deepEqual(await related(201), { moves: [], events: [], items: [] });
    });
});
