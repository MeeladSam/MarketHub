const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { test } = require('node:test');

test('Bana auth and cart contracts scope order operations', async (suite) => {
    assert.match(process.env.DB_NAME || '', /^markethub_test_[a-z0-9_]+$/);
    process.env.CHECKOUT_IDEMPOTENCY_ENABLED = 'true';
    process.env.JWT_SECRET = randomBytes(32).toString('hex');
    const { createApp } = require('../../src/app');
    const pool = require('../../src/config/database');
    const { generateToken } = require('../../src/utils/token');
    const { createSessionService } = require('../../src/services/session.service');
    const { createTenantService } = require('../../src/services/tenant.service');
    const { createCartService } = require('../../src/services/cart.service');
    const { createRedisClient } = require('../../src/config/redis');
    const { createSessionRepository } = require('../../src/repositories/session.repository');
    const { createCartRepository } = require('../../src/repositories/cart.repository');

    const users = new Map([
        ['11', { id: '11', role: 'customer', isActive: true }],
        ['12', { id: '12', role: 'customer', isActive: true }],
        ['13', { id: '13', role: 'customer', isActive: true }],
        ['20', { id: '20', role: 'merchant', isActive: true }],
        ['21', { id: '21', role: 'merchant', isActive: true }],
        ['22', { id: '22', role: 'merchant', isActive: false }]
    ]);
    const scopes = {
        '11:1': { tenantId: 1, storeId: 1, customerId: 1 },
        '12:2': { tenantId: 2, storeId: 2, customerId: 2 },
        '13:1': { tenantId: 1, storeId: 1, customerId: 3 }
    };
    const permissions = { '20:1': ['orders:read', 'orders:fulfill'], '21:1': ['orders:read'] };
    const tenantService = createTenantService({
        async findAccountById(id) { return users.get(id); },
        async findStoreById(id) { return { id, isActive: true }; },
        async getStorePermissions(id, store) { return permissions[id + ':' + store]; }
    });

    const redisUrl = process.env.MARKETHUB_TEST_REDIS_URL;
    const redis = redisUrl ? createRedisClient(redisUrl) : null;
    if (redis) await redis.connect();
    const isolation = 'markethub:test:' + randomUUID();
    const sessions = new Map();
    const sessionRepository = redis ? createSessionRepository(redis, { prefix: isolation + ':session' }) : {
        async createSession(id, userId) { sessions.set(id, { userId }); return true; },
        async findSession(id) { return sessions.get(id); },
        async deleteSession(id) { sessions.delete(id); }
    };
    const sessionService = createSessionService(sessionRepository);

    const memoryCarts = new Map();
    const cartRepository = redis ? createCartRepository(redis, { prefix: isolation + ':cart' }) : {
        async getCart(store, user) { return memoryCarts.get(store + ':' + user) || []; }
    };
    let cartUnavailable = false;
    const cartService = createCartService({
        async getCart(store, account) {
            if (cartUnavailable) throw new Error('Simulated unavailable cart');
            return cartRepository.getCart(store, account);
        }
    }, {
        async canAccessStore(account, store) { return Boolean(scopes[account + ':' + store]); },
        async productExistsInStore() { return true; }
    });
    async function loadFixture(product, quantity) {
        if (redis) {
            await redis.del(cartRepository.getKey('1', '11'));
            await cartRepository.addItem('1', '11', product, quantity);
        } else {
            memoryCarts.set('1:11', [{ productId: String(product), quantity }]);
        }
    }

    const tokens = new Map();
    for (const id of users.keys()) {
        const session = await sessionService.createSession(id);
        tokens.set(id, { token: generateToken(id, session.sessionId), sessionId: session.sessionId });
    }

    let cleanupCalled = 0;
    const cleanupReceipts = new Set();
    let safeRevision = 'rev-1';
    let cleanupMode = 'changed';
    const dependencies = {
        sessionService,
        userRepository: { async findById(id) { return users.get(id); } },
        tenantService,
        customerIdentityRepository: { async findCustomerScope(id, store) { return scopes[id + ':' + store]; } },
        cartService
    };
    const safeCleanup = {
        async getSnapshot(account, store) {
            return { ...await cartService.getCart(account, store), revision: safeRevision };
        },
        async removePurchasedIfUnchanged({ orderId, revision, items }) {
            cleanupCalled++;
            assert.equal(items.length, 1);
            if (cleanupMode === 'unavailable') throw new Error('Simulated post-commit Redis failure');
            if (cleanupReceipts.has(orderId)) return true;
            if (revision !== safeRevision || cleanupMode !== 'unchanged') return false;
            const [committed] = await pool.execute('SELECT id FROM orders WHERE id = ?', [orderId]);
            assert.equal(committed.length, 1);
            if (redis) await cartRepository.removeItem('1', '11', items[0].productId);
            else memoryCarts.delete('1:11');
            cleanupReceipts.add(orderId);
            return true;
        }
    };
    async function serverFor(options) {
        const app = createApp(options);
        return new Promise((resolve) => {
            const server = app.listen(0, '127.0.0.1', () => resolve(server));
        });
    }
    const firstServer = await serverFor(dependencies);
    const secondServer = await serverFor({ ...dependencies, cartCleanup: safeCleanup });
    suite.after(async () => {
        for (const server of [firstServer, secondServer]) {
            await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        }
        if (redis) {
            await redis.del(cartRepository.getKey('1', '11'));
            for (const [id, { sessionId }] of tokens) {
                try { await sessionService.revokeSession(sessionId, id); } catch (error) {
                    if (error.statusCode !== 401) throw error;
                }
            }
            await redis.quit();
        }
        await pool.end();
    });
    function request(path, { user, key, body, method = body ? 'POST' : 'GET', server = firstServer } = {}) {
        return fetch('http://127.0.0.1:' + server.address().port + '/api/stores' + path, {
            method,
            headers: {
                ...(user ? { Authorization: 'Bearer ' + tokens.get(user).token } : {}),
                ...(body ? { 'Content-Type': 'application/json' } : {}),
                ...(key ? { 'Idempotency-Key': key } : {})
            },
            body: body && JSON.stringify(path.endsWith('/checkout') ? { payment: { method: 'cod' }, ...body } : body)
        });
    }
    const quotePath = '/1/checkout/quote';
    const placePath = '/1/checkout';
    async function getQuote(server = firstServer) {
        const response = await request(quotePath, { method: 'POST', user: '11', server });
        assert.equal(response.status, 200);
        return response.json();
    }
    const shipping = { shippingCity: 'Nablus', shippingCountry: 'PS' };

    await suite.test('customer and merchant scope comes from their distinct trusted adapters', async () => {
        assert.equal((await request('/1/customer-orders')).status, 401);
        assert.equal((await request('/2/customer-orders', { user: '11' })).status, 403);
        assert.equal((await request('/1/customer-orders/301?customerId=1', { user: '13' })).status, 404);
        assert.equal((await request('/1/customer-orders/301?customerId=2', { user: '11' })).status, 200);
        assert.equal((await request('/1/merchant-orders', { user: '11' })).status, 403);
        assert.equal((await request('/1/merchant-orders', { user: '22' })).status, 403);
        assert.equal((await request('/2/merchant-orders', { user: '20' })).status, 403);
        assert.equal((await request('/1/merchant-orders', { user: '21' })).status, 200);
        const body = { expectedStatus: 'fulfilled', status: 'shipped' };
        assert.equal((await request('/1/merchant-orders/301/status', { user: '21', method: 'PATCH', body })).status, 403);
        assert.equal((await request('/1/merchant-orders/301/status', { user: '20', method: 'PATCH', body })).status, 200);
    });

    await suite.test('takes ownership and prices from the cart, then replays without Redis cart access', async () => {
        await loadFixture(102, 1);
        const quote = await getQuote();
        const body = { ...shipping, cartFingerprint: quote.cartFingerprint, items: [{ productId: 201, quantity: 1 }], customerId: 2 };
        const key = randomUUID();
        const response = await request(placePath, { user: '11', key, body });
        assert.equal(response.status, 201);
        const order = await response.json();
        assert.equal(order.total, '5.75');
        assert.equal(order.items[0].productId, 102);
        assert.equal(order.cartCleanup, 'pending');
        assert.equal((await cartService.getCart('11', '1')).items.length, 1);

        cartUnavailable = true;
        try {
            const replay = await request(placePath, { user: '11', key, body });
            assert.equal(replay.status, 201);
            assert.equal((await replay.json()).orderId, order.orderId);
            const withoutRevision = await request(placePath, { user: '11', key, body, server: secondServer });
            assert.equal(withoutRevision.status, 201);
            assert.equal((await withoutRevision.json()).cartCleanup, 'pending');
            assert.equal(cleanupCalled, 0);
            assert.equal((await request(placePath, { user: '11', key: randomUUID(), body })).status, 503);
        } finally {
            cartUnavailable = false;
        }
        assert.equal((await request('/1/customer-orders/' + order.orderId, { user: '11' })).status, 200);
    });

    await suite.test('changed and failing carts do not trigger destructive cleanup', async () => {
        await loadFixture(105, 1);
        assert.equal((await request(quotePath, { method: 'POST', user: '11', server: secondServer })).status, 409);
        assert.equal(cleanupCalled, 0);
        await loadFixture(108, 1);
        const quote = await getQuote(secondServer);
        safeRevision = 'rev-2';
        const changed = await request(placePath, {
            user: '11', key: randomUUID(), server: secondServer,
            body: { ...shipping, cartFingerprint: quote.cartFingerprint }
        });
        assert.equal(changed.status, 409);
        assert.equal((await changed.json()).code, 'STALE_QUOTE');
        assert.equal(cleanupCalled, 0);

        const refreshed = await getQuote(secondServer);
        cleanupMode = 'unavailable';
        const saved = await request(placePath, {
            user: '11', key: randomUUID(), server: secondServer,
            body: { ...shipping, cartFingerprint: refreshed.cartFingerprint }
        });
        assert.equal(saved.status, 201);
        assert.equal((await saved.json()).cartCleanup, 'pending');
        assert.equal(cleanupCalled, 1);
        assert.equal((await cartService.getCart('11', '1')).items[0].productId, '108');
    });

    await suite.test('a versioned adapter sees a committed order and preserves later cart additions on replay', async () => {
        await loadFixture(107, 1);
        cleanupMode = 'unchanged';
        safeRevision = 'rev-3';
        const quote = await getQuote(secondServer);
        const key = randomUUID();
        const body = { ...shipping, cartFingerprint: quote.cartFingerprint };
        const response = await request(placePath, { user: '11', key, body, server: secondServer });
        assert.equal(response.status, 201);
        const initial = await response.json();
        assert.equal(initial.cartCleanup, 'complete');
        assert.deepEqual((await cartService.getCart('11', '1')).items, []);

        await loadFixture(107, 1);
        safeRevision = 'rev-4';
        const replay = await request(placePath, { user: '11', key, body, server: secondServer });
        assert.equal(replay.status, 201);
        assert.equal((await replay.json()).orderId, initial.orderId);
        assert.deepEqual((await cartService.getCart('11', '1')).items, [{ productId: '107', quantity: 1 }]);
    });

    await suite.test('reprices under locks and rolls back every stale quote write before explicit reapproval', async () => {
        const product = 79001;
        await pool.execute(`INSERT INTO products (id, tenant_id, store_id, sku, title, category, price, stock_qty, created_at)
            VALUES (?, 1, 1, 'QUOTE-ONLY-01', 'Quote test', 'test', 11.25, 10, NOW())`, [product]);
        async function state() {
            const [[row]] = await pool.execute(`SELECT
                (SELECT COUNT(*) FROM orders) AS orders, (SELECT COUNT(*) FROM order_items) AS items,
                (SELECT COUNT(*) FROM payments) AS payments, (SELECT COUNT(*) FROM checkout_requests) AS receipts,
                (SELECT COUNT(*) FROM inventory_movements) AS movements,
                (SELECT COUNT(*) FROM product_sync_outbox) AS outbox,
                (SELECT stock_qty FROM products WHERE id = ?) AS stock`, [product]);
            return row;
        }
        const key = randomUUID();
        const submit = (quote) => request(placePath, {
            user: '11', key, body: { ...shipping, cartFingerprint: quote.cartFingerprint, total: '0.01' }
        });
        async function rejectStale(quote) {
            const before = await state();
            const response = await submit(quote);
            assert.equal(response.status, 409);
            assert.equal((await response.json()).code, 'STALE_QUOTE');
            assert.deepEqual(await state(), before);
        }
        await loadFixture(product, 1);
        const original = await getQuote();
        assert.equal(original.total, '11.25');
        await pool.execute('UPDATE products SET price = 12.28 WHERE id = ?', [product]);
        await rejectStale(original);
        const newPrice = await getQuote();
        assert.equal(newPrice.total, '12.28');
        await pool.execute("UPDATE stores SET currency = 'EUR' WHERE id = 1");
        try {
            await rejectStale(newPrice);
            const newCurrency = await getQuote();
            assert.equal(newCurrency.currency, 'EUR');
            await loadFixture(product, 2);
            await rejectStale(newCurrency);
            const accepted = await getQuote();
            assert.equal(accepted.total, '24.56');
            const before = await state();
            await rejectStale({ cartFingerprint: 'a'.repeat(64) });
            const response = await submit(accepted);
            assert.equal(response.status, 201);
            const order = await response.json();
            assert.equal(order.total, '24.56');
            assert.equal(order.currency, 'EUR');
            assert.deepEqual(await state(), {
                orders: before.orders + 1, items: before.items + 1, payments: before.payments + 1,
                receipts: before.receipts + 1, movements: before.movements + 1, outbox: before.outbox + 1,
                stock: before.stock - 2
            });
            await pool.execute('UPDATE products SET price = 99.00, is_active = 0 WHERE id = ?', [product]);
            const inactive = await request(quotePath, { method: 'POST', user: '11' });
            assert.equal(inactive.status, 409);
            const replay = await submit(accepted);
            assert.equal(replay.status, 201);
            assert.equal((await replay.json()).orderId, order.orderId);
            const afterReplay = await state();
            assert.equal(afterReplay.orders, before.orders + 1);
            assert.equal(afterReplay.stock, before.stock - 2);
        } finally {
            await pool.execute("UPDATE stores SET currency = 'SAR' WHERE id = 1");
        }
    });

    await suite.test('preserves a committed receipt from the earlier fingerprint format', async () => {
        const { placeOrder } = require('../../src/features/checkout/checkout.service');
        const { createHash } = require('node:crypto');
        const key = randomUUID();
        const legacy = await placeOrder({
            ...scopes['11:1'], ...shipping, items: [{ productId: 106, quantity: 1 }], payment: { method: 'cod' }
        }, key);
        const legacyFingerprint = createHash('sha256').update(JSON.stringify([[[106, 1]], null])).digest('hex');
        const response = await request(placePath, {
            user: '11', key, body: { ...shipping, cartFingerprint: legacyFingerprint }
        });
        assert.equal(response.status, 201);
        assert.equal((await response.json()).orderId, legacy.orderId);
    });

    await suite.test('a revoked session cannot read customer orders', async () => {
        await sessionService.revokeSession(tokens.get('12').sessionId, '12');
        assert.equal((await request('/2/customer-orders', { user: '12' })).status, 401);
    });
});
