const assert = require('node:assert/strict');
const { test } = require('node:test');
const express = require('express');

test('merchant orders use store scope and compare-and-set fulfillment', async (suite) => {
    assert.match(process.env.DB_NAME || '', /^markethub_test_[a-z0-9_]+$/);
    const pool = require('../../src/config/database');
    const router = require('../../src/features/merchant-orders/merchant-orders.routes');
    const app = express();
    app.use(express.json());
    const merchant = { role: 'merchant', tenantId: 1, storeId: 1 };
    app.use((req, res, next) => {
        if (req.get('Test-Actor') === 'merchant') req.orderActor = merchant;
        if (req.get('Test-Actor') === 'customer') req.orderActor = { ...merchant, role: 'customer' };
        next();
    });
    app.use('/merchant', router);
    const server = await new Promise((resolve) => {
        const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    suite.after(async () => {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        await pool.end();
    });
    const get = (path, actor = 'merchant') => fetch('http://127.0.0.1:' + server.address().port + '/merchant' + path, {
        headers: { 'Test-Actor': actor }
    });
    const patch = (id, expectedStatus, status) => fetch('http://127.0.0.1:' + server.address().port + '/merchant/' + id + '/status', {
        method: 'PATCH',
        headers: { 'Test-Actor': 'merchant', 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedStatus, status, storeId: 2 })
    });

    await suite.test('requires merchant identity and lists only the selected store', async () => {
        assert.equal((await get('/', '')).status, 401);
        assert.equal((await get('/', 'customer')).status, 403);
        const page = await (await get('/?status=paid&limit=1&tenantId=2&storeId=2')).json();
        assert.equal(page.orders.length, 1);
        assert.equal(page.hasMore, true);
        const next = await (await get('/?status=paid&limit=1&page=2')).json();
        assert.notEqual(next.orders[0].id, page.orders[0].id);
        assert.deepEqual([page.orders[0].id, next.orders[0].id].sort(), [301, 302]);
        assert.equal((await get('/?limit=101')).status, 400);
    });

    await suite.test('protects foreign order details and returns products for own orders', async () => {
        assert.equal((await get('/303')).status, 404);
        const order = await (await get('/301')).json();
        assert.equal(order.first_name, 'Test');
        assert.equal(order.items[0].product_id, 101);
        assert.equal(order.items[0].quantity, 2);
        assert.equal(order.nextStatus, 'fulfilled');
    });

    await suite.test('rejects unsupported transitions and foreign updates', async () => {
        assert.equal((await patch(301, 'paid', 'refunded')).status, 409);
        assert.equal((await patch(303, 'paid', 'fulfilled')).status, 404);
    });

    await suite.test('two attempts from one starting status allow one update', async () => {
        const responses = await Promise.all([patch(301, 'paid', 'fulfilled'), patch(301, 'paid', 'fulfilled')]);
        assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
        const result = await responses.find((response) => response.ok).json();
        assert.equal(result.status, 'fulfilled');
        assert.equal(result.nextStatus, 'shipped');
    });
});
