const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { test } = require('node:test');

test('authorized order and payment lifecycles', async (suite) => {
    assert.match(process.env.DB_NAME || '', /^markethub_test_payment_[a-z0-9_]+$/);
    process.env.CHECKOUT_IDEMPOTENCY_ENABLED = 'true';
    process.env.JWT_SECRET = randomBytes(40).toString('hex');
    const { createApp } = require('../../src/app');
    const { generateToken } = require('../../src/utils/token');
    const { createTenantService } = require('../../src/services/tenant.service');
    const orders = require('../../src/features/merchant-orders/merchant-orders.repository');
    const merchant = require('../../src/features/merchant-orders/merchant-orders.service');
    const checkout = require('../../src/features/checkout/checkout.service');
    const pool = require('../../src/config/database');
    const users = new Map([
        ['11', { id: '11', role: 'customer', isActive: true }],
        ['12', { id: '12', role: 'customer', isActive: true }],
        ['21', { id: '21', role: 'merchant', isActive: true }],
        ['22', { id: '22', role: 'merchant', isActive: true }],
        ['23', { id: '23', role: 'merchant', isActive: true }]
    ]);
    const grants = {
        '21:1': ['orders:read', 'orders:fulfill'],
        '22:1': ['orders:read'],
        '23:2': ['orders:read', 'orders:fulfill']
    };
    const accounts = { async findById(id) { return users.get(id); } };
    const tenantService = createTenantService({
        findAccountById: accounts.findById,
        async findStoreById(id) { return { id, isActive: true }; },
        async getStorePermissions(id, store) { return grants[id + ':' + store]; }
    });
    const scope1 = { tenantId: 1, storeId: 1, customerId: 1 };
    const scope2 = { tenantId: 2, storeId: 2, customerId: 2 };
    const sessions = new Map();
    const tokens = new Map();
    for (const id of users.keys()) {
        const sid = randomBytes(32).toString('hex');
        sessions.set(sid, id);
        tokens.set(id, generateToken(id, sid));
    }

    const app = createApp({
        sessionService: { async validateSession(sid, id) { assert.equal(sessions.get(sid), id); } },
        userRepository: accounts,
        tenantService,
        customerIdentityRepository: {
            async findCustomerScope(id, selectedStore) {
                if (id === '11' && selectedStore === 1) return scope1;
                if (id === '12' && selectedStore === 2) return scope2;
                return null;
            }
        },
        cartService: { async getCart() { throw new Error('No cart access expected in fulfillment tests'); } }
    });
    const server = await new Promise((resolve) => {
        const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    suite.after(async () => {
        await new Promise((resolve) => server.close(resolve));
        await pool.end();
    });

    const call = (user, path, body) => fetch('http://127.0.0.1:' + server.address().port + '/api/stores' + path, {
        method: body ? 'PATCH' : 'GET',
        headers: {
            ...(user ? { Authorization: 'Bearer ' + tokens.get(user) } : {}),
            ...(body ? { 'Content-Type': 'application/json' } : {})
        },
        body: body ? JSON.stringify(body) : undefined
    });
    const transition = (id, expectedStatus, status, { user = '21', store = 1, cashCollected } = {}) => call(
        user, '/' + store + '/merchant-orders/' + id + '/status',
        { expectedStatus, status, ...(cashCollected === undefined ? {} : { cashCollected }) }
    );
    const sqlState = async (id) => (await pool.execute(
        'SELECT o.status, p.status paymentStatus FROM orders o JOIN payments p ON p.checkout_order_id=o.id WHERE o.id=?',
        [id]
    ))[0][0];
    const place = (scope, productId, payment) => checkout.placeOrder({
        ...scope, shippingCity: 'Nablus', shippingCountry: 'PS', items: [{ productId, quantity: 1 }], payment
    }, randomUUID());
    const expiry = '12/' + String(new Date().getUTCFullYear() + 1).slice(-2);
    const card = { method: 'mock_card', card: { holder: 'DEMO CUSTOMER', number: '4242424242424242', expiration: expiry, cvv: '123' } };
    const codPayment = { method: 'cod' };
    const cod = await place(scope1, 112, codPayment);
    const online = await place(scope1, 111, card);
    const foreign = await place(scope2, 201, codPayment);

    await suite.test('lists independent payment state and scopes order details and fulfillment actions', async () => {
        const list = await (await call('11', '/1/customer-orders?status=pending&limit=1')).json();
        assert.equal(list.orders.length, 1);
        assert.equal(list.hasMore, true);
        assert.ok(list.orders[0].payment?.method);
        const own = await (await call('11', '/1/customer-orders/' + online.orderId)).json();
        assert.equal(own.items[0].title, 'Mock payment item');
        assert.equal(own.status, 'pending');
        assert.deepEqual(own.payment, {
            method: 'mock_card', status: 'paid', amount: '7.25', currency: 'SAR', managedCheckout: true
        });
        assert.equal((await call('11', '/1/customer-orders/' + foreign.orderId)).status, 404);
        assert.equal((await call('12', '/1/customer-orders/' + online.orderId)).status, 403);
        const listMerchant = await (await call('21', '/1/merchant-orders?status=pending&limit=1')).json();
        assert.equal(listMerchant.hasMore, true);
        assert.ok(listMerchant.orders[0].payment);
        const readOnly = await (await call('22', '/1/merchant-orders/' + cod.orderId)).json();
        assert.equal(readOnly.nextStatus, null);
        assert.equal(readOnly.payment.status, 'unpaid');
        const legacy = await (await call('11', '/1/customer-orders/241')).json();
        assert.equal(legacy.status, 'paid');
        assert.equal(legacy.payment.method, 'card');
        assert.equal(legacy.payment.managedCheckout, false);
    });

    await suite.test('rejects unauthorized payment state changes and verifies scoped reads', async () => {
        assert.equal((await transition(cod.orderId, 'pending', 'confirmed', { user: null })).status, 401);
        assert.equal((await transition(cod.orderId, 'pending', 'confirmed', { user: '22' })).status, 403);
        assert.equal((await transition(cod.orderId, 'pending', 'confirmed', { user: '11' })).status, 403);
        assert.equal((await transition(foreign.orderId, 'pending', 'confirmed')).status, 404);
        assert.equal((await transition(cod.orderId, 'pending', 'confirmed', { user: '23' })).status, 403);
        assert.equal((await transition(cod.orderId, 'pending', 'confirmed', { user: '23', store: 2 })).status, 404);
        await assert.rejects(merchant.changeStatus({ role: 'merchant', tenantId: 1, storeId: 1 }, cod.orderId,
            { expectedStatus: 'pending', status: 'confirmed' }), { statusCode: 403 });
        assert.deepEqual(await sqlState(cod.orderId), { status: 'pending', paymentStatus: 'unpaid' });
    });

    await suite.test('COD remains unpaid through confirmation, processing and shipping', async () => {
        assert.equal((await transition(cod.orderId, 'pending', 'shipped')).status, 409);
        assert.equal((await transition(cod.orderId, 'pending', 'confirmed', { cashCollected: true })).status, 409);
        assert.equal((await transition(cod.orderId, 'pending', 'cancelled')).status, 409);
        for (const [start, next] of [['pending', 'confirmed'], ['confirmed', 'processing'], ['processing', 'shipped']]) {
            const response = await transition(cod.orderId, start, next);
            assert.equal(response.status, 200);
            assert.equal((await response.json()).payment.status, 'unpaid');
            assert.deepEqual(await sqlState(cod.orderId), { status: next, paymentStatus: 'unpaid' });
        }
        const details = await (await call('21', '/1/merchant-orders/' + cod.orderId)).json();
        assert.equal(details.requiresCashConfirmation, true);
        assert.equal((await transition(cod.orderId, 'shipped', 'delivered')).status, 409);
        assert.equal((await transition(cod.orderId, 'shipped', 'delivered', { cashCollected: 'true' })).status, 400);
    });

    await suite.test('rolls back cash capture when the later order write fails', async () => {
        const original = orders.updateStatus;
        orders.updateStatus = async (connection, scope, id, from, to) => {
            assert.equal(await original(connection, scope, id, from, to), true);
            const [[row]] = await connection.execute('SELECT status FROM payments WHERE checkout_order_id=?', [id]);
            assert.equal(row.status, 'captured');
            throw Object.assign(new Error('Isolated failure after both writes'), { statusCode: 409 });
        };
        try {
            const response = await transition(cod.orderId, 'shipped', 'delivered', { cashCollected: true });
            assert.equal(response.status, 409);
            assert.match((await response.json()).message, /after both writes/);
        } finally {
            orders.updateStatus = original;
        }
        assert.deepEqual(await sqlState(cod.orderId), { status: 'shipped', paymentStatus: 'unpaid' });
    });

    await suite.test('competing COD confirmations capture the original payment once', async () => {
        const responses = await Promise.all([
            transition(cod.orderId, 'shipped', 'delivered', { cashCollected: true }),
            transition(cod.orderId, 'shipped', 'delivered', { cashCollected: true })
        ]);
        assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
        assert.deepEqual(await sqlState(cod.orderId), { status: 'delivered', paymentStatus: 'captured' });
        const [[{ count }]] = await pool.execute('SELECT COUNT(*) AS count FROM payments WHERE order_id=?', [cod.orderId]);
        assert.equal(count, 1);
        const details = await (await call('11', '/1/customer-orders/' + cod.orderId)).json();
        assert.equal(details.payment.status, 'paid');
        assert.equal(details.status, 'delivered');
    });

    await suite.test('online fulfillment never captures cash or writes a second payment', async () => {
        for (const [start, next] of [['pending', 'confirmed'], ['confirmed', 'processing'], ['processing', 'shipped'], ['shipped', 'delivered']]) {
            if (next === 'delivered') assert.equal((await transition(online.orderId, start, next, { cashCollected: true })).status, 409);
            const response = await transition(online.orderId, start, next);
            assert.equal(response.status, 200);
            assert.deepEqual(await sqlState(online.orderId), { status: next, paymentStatus: 'captured' });
        }
    });
});
