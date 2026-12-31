const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const { openLab, assertLabRedis } = require('../environment/lab-guard');

test('real application composition shares identity, sessions, carts and committed orders', async (suite) => {
    await assertLabRedis();
    const sql = await openLab();
    process.env.MARKETHUB_IDENTITY_SCHEMA = 'proposed-v1';
    process.env.CHECKOUT_IDEMPOTENCY_ENABLED = 'true';
    process.env.REDIS_URL = process.env.MARKETHUB_TEST_REDIS_URL;
    process.env.MARKETHUB_REDIS_PREFIX = 'markethub:bana:' + randomUUID();
    const cartModule = require('../../../src/repositories/cart.repository');
    const { createCartRepository } = cartModule;
    let disconnectCleanup = false;
    cartModule.createCartRepository = (client, options) => {
        const repository = createCartRepository(client, options);
        const remove = repository.removePurchasedIfUnchanged;
        repository.removePurchasedIfUnchanged = async (args) => {
            if (disconnectCleanup) {
                const [[record]] = await sql.execute('SELECT id FROM orders WHERE id = ?', [args.orderId]);
                assert.equal(record.id, args.orderId, 'The order is committed before contacting Redis');
                // Cause an actual command rejection on a dedicated disconnected Redis client.
                return createCartRepository(createRedisClient(process.env.REDIS_URL), options)
                    .removePurchasedIfUnchanged(args);
            }
            return remove(args);
        };
        return repository;
    };
    const { composeApplication } = require('../../../src/composition');
    cartModule.createCartRepository = createCartRepository;
    const { createRedisClient } = require('../../../src/config/redis');
    const { hashPassword } = require('../../../src/utils/password');
    const { verifyToken, generateToken } = require('../../../src/utils/token');
    const redis = createRedisClient(process.env.REDIS_URL);
    await redis.connect();
    suite.after(() => { redis.destroy(); });
    suite.after(() => sql.end());
    const { app, close } = await composeApplication();
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    suite.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await close();
    });
    const base = 'http://127.0.0.1:' + server.address().port + '/api';
    const pass = 'Fixture' + randomUUID() + '1!';
    async function call(path, { method = 'GET', token, body, key, status = 200 } = {}) {
        const response = await fetch(base + path, { method, headers: {
            ...(token ? { Authorization: 'Bearer ' + token } : {}),
            ...(body ? { 'Content-Type': 'application/json' } : {}),
            ...(key ? { 'Idempotency-Key': key } : {})
        }, body: body && JSON.stringify(body) });
        const data = await response.json();
        assert.equal(response.status, status, path + ': ' + (data.message ?? ''));
        return data;
    }
    const login = (email, status = 200, password = pass) => call('/auth/login', { method: 'POST', body: { email, password }, status });
    async function register(email) {
        const input = { fullName: 'Synthetic customer', email, password: pass };
        const result = await Promise.all([201, 409].map(() => fetch(base + '/auth/register', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input)
        })));
        assert.deepEqual(result.map(x => x.status).sort(), [201, 409]);
        return login(email);
    }
    const email = randomUUID() + '@example.invalid';
    const otherEmail = randomUUID() + '@example.invalid';
    const buyer = await register(email);
    const other = await register(otherEmail);
    const secondSession = await login(email);
    await login(email, 401, 'Incorrect demo password 123!');
    await call('/ready');
    await call('/stores/1/customer-orders', { status: 401 });
    await call('/stores/1/customer-orders', { token: 'invalid', status: 401 });
    await call('/accounts/me', { token: buyer.token });
    await call('/profile/me', { token: buyer.token, method: 'PATCH', body: { fullName: 'Updated synthetic customer' } });
    await call('/cart/1', { token: buyer.token, status: 403 });
    const [[persisted]] = await sql.execute('SELECT password_hash AS hash FROM mh_accounts WHERE email = ?', [email]);
    assert.match(persisted.hash, /^\$2[aby]\$/);
    await sql.execute('INSERT IGNORE INTO mh_store_access (store_id) VALUES (1),(2)');
    async function makeCustomer(tenant, store) {
        const [created] = await sql.execute(`INSERT INTO customers (tenant_id,store_id,email,first_name,last_name,country_code,created_at)
            VALUES (?, ?, ?, 'Synthetic', 'Customer', 'PS', NOW())`, [tenant, store, randomUUID() + '@example.invalid']);
        return created.insertId;
    }
    const ownCustomer = await makeCustomer(1, 1);
    await sql.execute('INSERT INTO mh_customer_links (account_id,store_id,customer_id) VALUES (?,1,?),(?,2,?),(?,1,?)',
        [buyer.user.id, ownCustomer, buyer.user.id, await makeCustomer(2, 2), other.user.id, await makeCustomer(1, 1)]);
    const cart = createCartRepository(redis, { prefix: process.env.MARKETHUB_REDIS_PREFIX + ':cart' });
    const add = (productId, quantity = 1, status = 200) => call('/cart/1/items', {
        token: buyer.token, method: 'POST', body: { productId, quantity }, status
    });
    const snapshot = () => cart.getSnapshot(buyer.user.id, 1);
    const quote = () => call('/stores/1/checkout/quote', { token: buyer.token, method: 'POST' });
    const submit = (q, key, status, payment = { method: 'cod' }) => call('/stores/1/checkout', {
        method: 'POST', token: buyer.token, key, status,
        body: { shippingCity: 'Nablus', shippingCountry: 'PS', cartFingerprint: q.cartFingerprint, payment,
            tenantId: 2, customerId: 2, total: '0.01' }
    });
    await suite.test('separate stores and customers, atomic cart mutation and fresh revision after TTL', async () => {
        await call('/cart/2', { token: buyer.token });
        await call('/cart/2', { token: other.token, status: 403 });
        await add(201, 1, 404);
        await add(101, 0, 400);
        await add('18446744073709551616', 1, 400);
        const legacyKey = cart.getKey(1, other.user.id);
        await redis.hSet(legacyKey, '104', '1');
        await redis.pExpire(legacyKey, 10000);
        const ttl = await redis.pTTL(legacyKey);
        const legacy = await cart.getSnapshot(other.user.id, 1);
        assert.deepEqual(legacy.items, [{ productId: '104', quantity: 1 }]);
        assert.ok(legacy.revision);
        assert.ok(await redis.pTTL(legacyKey) <= ttl);
        assert.deepEqual(await cart.getSnapshot(other.user.id, 1), legacy);
        await cart.clearCart(1, other.user.id);
        await Promise.all([add(101), add(101)]);
        const first = await snapshot();
        assert.equal(first.items[0].quantity, 2);
        assert.ok(first.revision);
        assert.equal((await call('/cart/1', { token: other.token })).items.length, 0);
        await call('/cart/1/items/101', { token: buyer.token, method: 'PATCH', body: { quantity: 1 } });
        assert.notEqual((await snapshot()).revision, first.revision);
        await redis.pExpire(cart.getKey(1, buyer.user.id), 20);
        await sleep(85);
        await add(101);
        assert.notEqual((await snapshot()).revision, first.revision);
        assert.equal(await cart.removePurchasedIfUnchanged({
            accountId: buyer.user.id, storeId: 1, orderId: 8880001, revision: first.revision, items: first.items
        }), false);
    });
    let saved;
    await suite.test('stale quote and declined payment retain cart; commit and replay preserve recreated cart', async () => {
        const stale = await quote();
        await add(102);
        const current = await snapshot();
        const key = randomUUID();
        assert.equal((await submit(stale, key, 409)).code, 'STALE_QUOTE');
        assert.deepEqual(await snapshot(), current);
        const fresh = await quote();
        const exp = '12/' + String(new Date().getFullYear() + 2).slice(-2);
        await submit(fresh, key, 402, { method: 'mock_card', card: { number: '4000000000000002', holder: 'Fixture', expiration: exp, cvv: '123' } });
        assert.deepEqual(await snapshot(), current);
        saved = await submit(fresh, key, 201);
        assert.equal(saved.cartCleanup, 'complete');
        assert.deepEqual((await snapshot()).items, []);
        await call('/stores/1/checkout/quote', { token: buyer.token, method: 'POST', status: 400 });
        const [[savedRow]] = await sql.execute(`SELECT o.customer_id, o.tenant_id, o.total, p.status AS paymentStatus,
            (SELECT COUNT(*) FROM inventory_movements WHERE reason = CONCAT('Checkout order ', o.id)) AS movements
            FROM orders o JOIN payments p ON p.checkout_order_id = o.id WHERE o.id = ?`, [saved.orderId]);
        assert.deepEqual(savedRow, { customer_id: ownCustomer, tenant_id: 1, total: '11.00', paymentStatus: 'unpaid', movements: 2 });
        await add(102);
        const recreated = await snapshot();
        assert.equal((await submit(fresh, key, 201)).orderId, saved.orderId);
        assert.deepEqual(await snapshot(), recreated);
        await call('/stores/1/customer-orders/' + saved.orderId, { token: other.token, status: 404 });
        await call('/stores/2/customer-orders/' + saved.orderId, { token: buyer.token, status: 404 });
    });
    await suite.test('explicit merchant grants, revocation, and COD transition race', async () => {
        const merchantEmail = randomUUID() + '@example.invalid';
        const [record] = await sql.execute("INSERT INTO mh_accounts (email,full_name,password_hash,role) VALUES (?, 'Merchant fixture', ?, 'merchant')",
            [merchantEmail, await hashPassword(pass)]);
        await sql.execute("INSERT INTO mh_store_grants VALUES (?,1,'orders:read')", [record.insertId]);
        const merchant = await login(merchantEmail);
        await call('/stores/1/merchant-orders', { token: buyer.token, status: 403 });
        await call('/stores/2/merchant-orders', { token: merchant.token, status: 403 });
        await call('/stores/1/merchant-orders', { token: merchant.token });
        const path = '/stores/1/merchant-orders/' + saved.orderId + '/status';
        const update = (expectedStatus, status, httpStatus = 200, cashCollected = false) => call(path, {
            method: 'PATCH', token: merchant.token, status: httpStatus, body: { expectedStatus, status, cashCollected }
        });
        await update('pending', 'confirmed', 403);
        await sql.execute("DELETE FROM mh_store_grants WHERE account_id=? AND permission='orders:read'", [record.insertId]);
        await sql.execute("INSERT INTO mh_store_grants VALUES (?,1,'orders:fulfill')", [record.insertId]);
        await call('/stores/1/merchant-orders/' + saved.orderId, { token: merchant.token, status: 403 });
        await call('/stores/2/merchant-orders/' + saved.orderId + '/status', {
            token: merchant.token, method: 'PATCH', status: 403,
            body: { expectedStatus: 'pending', status: 'confirmed' }
        });
        assert.deepEqual(await update('pending', 'confirmed'), { id: saved.orderId, status: 'confirmed' });
        await sql.execute("INSERT INTO mh_store_grants VALUES (?,1,'orders:read')", [record.insertId]);
        const detail = await update('confirmed', 'processing');
        assert.equal(detail.status, 'processing');
        assert.ok(Array.isArray(detail.items));
        assert.ok(detail.payment);
        await update('processing', 'shipped');
        await update('shipped', 'delivered', 409);
        await sql.execute("DELETE FROM mh_store_grants WHERE account_id=? AND permission='orders:read'", [record.insertId]);
        const payload = { expectedStatus: 'shipped', status: 'delivered', cashCollected: true };
        const attempts = await Promise.all(Array.from({ length: 2 }, () => fetch(base + path, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + merchant.token },
            body: JSON.stringify(payload)
        })));
        assert.deepEqual(attempts.map(resp => resp.status).sort(), [200, 409]);
        assert.deepEqual(await attempts.find(resp => resp.status === 200).json(), { id: saved.orderId, status: 'delivered' });
        const [[payment]] = await sql.execute('SELECT status FROM payments WHERE checkout_order_id = ?', [saved.orderId]);
        assert.equal(payment.status, 'captured');
        await sql.execute('DELETE FROM mh_store_grants WHERE account_id = ?', [record.insertId]);
        await call('/stores/1/merchant-orders', { token: merchant.token, status: 403 });
        await update('shipped', 'delivered', 403, true);
    });
    await suite.test('rebounds from a post-commit Redis command failure without consuming twice', async () => {
        const before = await snapshot();
        const currentQuote = await quote();
        const key = randomUUID();
        const [[stock]] = await sql.execute('SELECT stock_qty AS units FROM products WHERE id = 102');
        disconnectCleanup = true;
        let committed;
        try {
            committed = await submit(currentQuote, key, 201);
            assert.equal(committed.cartCleanup, 'pending');
            assert.deepEqual(await snapshot(), before);
        } finally {
            disconnectCleanup = false;
        }
        const replay = await submit(currentQuote, key, 201);
        assert.equal(replay.orderId, committed.orderId);
        assert.equal(replay.cartCleanup, 'complete');
        assert.deepEqual((await snapshot()).items, []);
        const [[after]] = await sql.execute('SELECT stock_qty AS units FROM products WHERE id = 102');
        assert.equal(after.units, stock.units - 1);
    });
    await suite.test('S04 suspension rejects new requests and allows an admitted checkout to finish', async () => {
        const buyerToken = other.token;
        await call('/cart/1/items', { token: buyerToken, method: 'POST', body: { productId: 101, quantity: 1 } });
        const accepted = await call('/stores/1/checkout/quote', { token: buyerToken, method: 'POST' });
        const repository = require('../../../src/features/checkout/checkout.repository');
        const lock = repository.lockProduct;
        let reached, resume;
        const entered = new Promise(resolve => { reached = resolve; });
        const release = new Promise(resolve => { resume = resolve; });
        repository.lockProduct = async (...args) => {
            reached();
            await release;
            return lock(...args);
        };
        const body = { shippingCity: 'Nablus', shippingCountry: 'PS', cartFingerprint: accepted.cartFingerprint,
            payment: { method: 'cod' } };
        const key = randomUUID();
        const pending = call('/stores/1/checkout', { token: buyerToken, method: 'POST', body, key, status: 201 });
        try {
            await entered;
            await sql.execute('UPDATE mh_accounts SET is_active=FALSE WHERE id=?', [other.user.id]);
            await call('/stores/1/checkout', { token: buyerToken, method: 'POST', body, key: randomUUID(), status: 403 });
            await call('/stores/1/customer-orders', { token: buyerToken, status: 403 });
        } finally {
            repository.lockProduct = lock;
            resume();
        }
        const committed = await pending;
        const [[row]] = await sql.execute('SELECT COUNT(*) AS n FROM orders WHERE id=?', [committed.orderId]);
        assert.equal(row.n, 1);
        console.log('S04 admitted checkout committed; post-suspension requests denied');
    });

    await suite.test('expires or revokes exact session and rechecks active account', async () => {
        const sid = verifyToken(secondSession.token).sid;
        const forgedOwner = generateToken(other.user.id, sid);
        await call('/accounts/me', { token: forgedOwner, status: 401 });
        await call('/auth/logout', { token: buyer.token, method: 'POST' });
        await call('/accounts/me', { token: buyer.token, status: 401 });
        await call('/accounts/me', { token: secondSession.token });
        const expiringSession = await login(email);
        const expires = verifyToken(expiringSession.token).sid;
        await redis.pExpire(process.env.MARKETHUB_REDIS_PREFIX + ':session:' + expires, 20);
        await sleep(85);
        await call('/accounts/me', { token: expiringSession.token, status: 401 });
        await sql.execute('UPDATE mh_accounts SET is_active = FALSE WHERE id = ?', [buyer.user.id]);
        await call('/accounts/me', { token: secondSession.token, status: 403 });
        await login(email, 403);
    });
});
