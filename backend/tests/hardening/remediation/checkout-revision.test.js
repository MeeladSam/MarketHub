const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { openLab, assertLabRedis } = require('../environment/lab-guard');

test('D01 scoped cart revision is consumed once', { timeout: 45000 }, async t => {
    await assertLabRedis();
    const sql = await openLab();
    t.after(() => sql.end());
    process.env.MARKETHUB_IDENTITY_SCHEMA = 'proposed-v1';
    process.env.CHECKOUT_IDEMPOTENCY_ENABLED = 'true';
    process.env.REDIS_URL = process.env.MARKETHUB_TEST_REDIS_URL;
    process.env.MARKETHUB_REDIS_PREFIX = 'markethub:d01:' + randomUUID();
    const cartModule = require('../../../src/repositories/cart.repository');
    const original = cartModule.createCartRepository;
    let barrier, arrivals, release, cleanupFailure = false;
    cartModule.createCartRepository = (client, options) => {
        const repo = original(client, options);
        const snapshot = repo.getSnapshot;
        const cleanup = repo.removePurchasedIfUnchanged;
        repo.getSnapshot = async (...args) => {
            const result = await snapshot(...args);
            if (barrier) {
                const waiting = barrier;
                arrivals.push(result);
                if (arrivals.length === 2) {
                    barrier = null;
                    release();
                }
                await waiting;
            }
            return result;
        };
        repo.removePurchasedIfUnchanged = async (...args) => {
            if (cleanupFailure) throw Error('test-only cleanup failure');
            return cleanup(...args);
        };
        return repo;
    };
    const { composeApplication } = require('../../../src/composition');
    cartModule.createCartRepository = original;
    const { createRedisClient } = require('../../../src/config/redis');
    const redis = createRedisClient(process.env.REDIS_URL);
    await redis.connect();
    t.after(() => redis.destroy());
    const cart = original(redis, { prefix: process.env.MARKETHUB_REDIS_PREFIX + ':cart' });
    const { app, close } = await composeApplication();
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => { await new Promise(resolve => server.close(resolve)); await close(); });
    const base = 'http://127.0.0.1:' + server.address().port + '/api';
    async function call(path, token, body, key) {
        const response = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST',
            headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }),
                ...(key && { 'Idempotency-Key': key }) }, body: body === undefined ? undefined : JSON.stringify(body) });
        return { status: response.status, body: await response.json() };
    }
    const credentials = { email: randomUUID() + '@example.invalid', password: 'Fixture' + randomUUID() + '1!' };
    assert.equal((await call('/auth/register', null, { ...credentials, fullName: 'Revision Fixture' })).status, 201);
    const first = (await call('/auth/login', null, credentials)).body;
    const second = (await call('/auth/login', null, credentials)).body;
    assert.notEqual(first.token, second.token);
    await sql.execute('INSERT IGNORE INTO mh_store_access(store_id) VALUES (1)');
    const [customer] = await sql.execute("INSERT INTO customers(tenant_id,store_id,email,first_name,last_name,country_code,created_at) VALUES(1,1,?,'Test','Revision','PS',NOW())", [credentials.email]);
    await sql.execute('INSERT INTO mh_customer_links VALUES (?,1,?)', [first.user.id, customer.insertId]);
    const product = 101;
    await sql.execute('UPDATE products SET stock_qty=20 WHERE id=?', [product]);
    const add = async () => assert.equal((await call('/cart/1/items', first.token, { productId: product, quantity: 1 })).status, 200);
    const quote = async () => {
        const q = await call('/stores/1/checkout/quote', first.token, {});
        assert.equal(q.status, 200);
        return q.body;
    };
    function submit(token, q, key, payment = { method: 'cod' }) {
        return call('/stores/1/checkout', token, { shippingCity: 'Nablus', shippingCountry: 'PS', cartFingerprint: q.cartFingerprint, payment }, key);
    }
    async function state() {
        const [[row]] = await sql.execute(`SELECT
            (SELECT COUNT(*) FROM orders WHERE customer_id=?) AS orders,
            (SELECT COUNT(*) FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.customer_id=?) AS items,
            (SELECT COUNT(*) FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.customer_id=?) AS payments,
            (SELECT COUNT(*) FROM inventory_movements m JOIN orders o ON m.reason=CONCAT('Checkout order ',o.id) WHERE o.customer_id=?) AS movements,
            (SELECT COUNT(*) FROM checkout_requests WHERE customer_id=?) AS receipts,
            (SELECT stock_qty FROM products WHERE id=?) AS stock`, [customer.insertId,customer.insertId,customer.insertId,customer.insertId,customer.insertId,product]);
        return row;
    }
    await add();
    const q = await quote();
    arrivals = [];
    barrier = new Promise(resolve => { release = resolve; });
    const keyA = randomUUID(), keyB = randomUUID();
    const results = await Promise.all([submit(first.token,q,keyA), submit(second.token,q,keyB)]);
    assert.equal(arrivals.length, 2);
    assert.deepEqual(arrivals[0], arrivals[1]);
    const after = await state();
    const remaining = await cart.getSnapshot(first.user.id,1);
    console.log('D01 race', JSON.stringify({ statuses: results.map(r=>r.status), state: after,
        sameRevision: true, remainingLines: remaining.items.length, cleanup: results.map(r=>r.body.cartCleanup ?? null) }));
    if (process.env.D01_EXPECT_DUPLICATE === '1') {
        assert.deepEqual(results.map(r=>r.status), [201,201]);
        assert.deepEqual(after,{orders:2,items:2,payments:2,movements:2,receipts:2,stock:18});
        return;
    }
    assert.deepEqual(results.map(r=>r.status).sort(), [201,409]);
    assert.deepEqual(after,{orders:1,items:1,payments:1,movements:1,receipts:1,stock:19});
    assert.equal(remaining.items.length,0);
    const winningKey = results[0].status===201 ? keyA : keyB;
    const winningOrder = results.find(r=>r.status===201).body.orderId;
    const replays = await Promise.all([submit(first.token,q,winningKey),submit(second.token,q,winningKey)]);
    assert.ok(replays.every(r=>r.status===201 && r.body.orderId===winningOrder));
    assert.deepEqual(await state(),after);
    await add();
    const next = await quote();
    const retryKey = randomUUID();
    const decline = await submit(first.token,next,retryKey,{method:'mock_card',card:{number:'4000000000000002',holder:'Fixture',expiration:'12/'+String(new Date().getFullYear()+2).slice(-2),cvv:'123'}});
    assert.equal(decline.status,402);
    assert.deepEqual(await state(),after);
    cleanupFailure = true;
    const saved = await submit(first.token,next,retryKey);
    assert.equal(saved.status,201);
    assert.equal(saved.body.cartCleanup,'pending');
    assert.equal((await submit(second.token,next,randomUUID())).status,409);
    cleanupFailure = false;
    const recovered = await submit(first.token,next,retryKey);
    assert.equal(recovered.body.orderId,saved.body.orderId);
    assert.equal(recovered.body.cartCleanup,'complete');
    await add();
    assert.equal((await submit(first.token,await quote(),randomUUID())).status,201);
    assert.deepEqual(await state(),{orders:3,items:3,payments:3,movements:3,receipts:3,stock:17});
    console.log('D01 recovery',JSON.stringify(await state()));
});

