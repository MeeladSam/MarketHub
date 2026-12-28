const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { setTimeout: sleep } = require('node:timers/promises');
const { createClient } = require('redis');
const { openLab, assertLabRedis } = require('../environment/lab-guard');

test('Customer provisioning on a fresh 013 lab', async t => {
    await assertLabRedis();
    const db = await openLab();
    t.after(() => db.end());
    const row = async (sql, args = []) => (await db.execute(sql, args))[0][0];
    const [columns] = await db.query(`SELECT COLUMN_NAME AS field, COLUMN_TYPE AS definition,
        CHARACTER_SET_NAME AS charset FROM information_schema.columns
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='customers'
          AND COLUMN_NAME IN ('first_name','last_name','email') ORDER BY COLUMN_NAME`);
    assert.deepEqual(columns, ['email', 'first_name', 'last_name'].map(field => ({
        field, definition: field === 'email' ? 'varchar(190)' : 'varchar(60)', charset: 'utf8mb4'
    })));
    console.log(JSON.stringify({ ...await row('SELECT VERSION() AS engine'), columns }));
    const baseline = await row(`SELECT (SELECT COUNT(*) FROM customers) AS customers,
        (SELECT COUNT(*) FROM mh_customer_links) AS links,
        (SELECT COUNT(*) FROM mh_store_access) AS stores,
        (SELECT COUNT(*) FROM information_schema.referential_constraints WHERE constraint_schema=DATABASE()
          AND constraint_name IN ('fk_link_store_customer','fk_customer_store_tenant')) AS constraintsPresent`);
    assert.deepEqual(baseline, { customers: 2, links: 0, stores: 0, constraintsPresent: 2 });
    const prefix = 'markethub:enrollment:' + randomUUID();
    Object.assign(process.env, {
        MARKETHUB_IDENTITY_SCHEMA: 'proposed-v1', CHECKOUT_IDEMPOTENCY_ENABLED: 'true',
        MARKETHUB_CUSTOMER_PROVISIONING_STORES: '1:1,2:2',
        MARKETHUB_REDIS_PREFIX: prefix, REDIS_URL: process.env.MARKETHUB_TEST_REDIS_URL
    });
    const redis = createClient({ url: process.env.REDIS_URL, socket: { reconnectStrategy: false } });
    await redis.connect();
    t.after(() => redis.destroy());
    const pool = require('../../../src/config/database');
    const { app, close } = await require('../../../src/composition').composeApplication();
    const listener = app.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    t.after(async () => {
        await new Promise(resolve => listener.close(resolve));
        await close();
    });
    const endpoint = 'http://127.0.0.1:' + listener.address().port + '/api/';
    const password = 'Demo!' + randomUUID() + 'Aa2';
    async function request(path, token, expected, body, key) {
        const response = await fetch(endpoint + path, {
            method: path === 'profile/me' && body ? 'PATCH' : body ? 'POST' : 'GET',
            headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }),
                ...(key && { 'Idempotency-Key': key }) }, body: JSON.stringify(body)
        });
        assert.equal(response.status, expected, path + ' HTTP ' + response.status);
        return response.json();
    }
    async function buyer(email = randomUUID() + '@example.invalid', fullName = 'Demo Shopper') {
        await request('auth/register', null, 201, { email, password, fullName });
        const { token, user } = await request('auth/login', null, 200, { email, password });
        return { token, id: user.id, email };
    }
    const add = (who, store = 1, productId = 101, status = 200, key = randomUUID(), quantity = 1) =>
        request('cart/' + store + '/items', who.token, status, { productId, quantity }, key);
    const cartKey = who => prefix + ':cart:store:1:user:' + who.id;
    const state = (who, store = 1) => row(`SELECT
        (SELECT COUNT(*) FROM customers WHERE email=? AND store_id=?) AS customers,
        (SELECT COUNT(*) FROM mh_customer_links WHERE account_id=? AND store_id=?) AS links,
        (SELECT COUNT(*) FROM mh_customer_links l JOIN customers c ON c.id=l.customer_id AND c.store_id=l.store_id
         JOIN stores s ON s.id=l.store_id AND c.tenant_id=s.tenant_id
         WHERE l.account_id=? AND l.store_id=? AND c.email=?) AS valid`,
    [who.email, store, who.id, store, who.id, store, who.email]);
    const empty = { customers: 0, links: 0, valid: 0 };
    const one = { customers: 1, links: 1, valid: 1 };
    const first = await buyer();
    await db.query('INSERT INTO mh_store_access(store_id,is_active) VALUES (1,1),(2,0)');
    const address = n => 'a'.repeat(n - 130) + '@' + 'b'.repeat(62) + '.' + 'c'.repeat(62) + '.org';
    const arabic = '\u0645';
    const supplementary = '\u{10400}';
    for (const field of ['first', 'last', 'email']) {
        const limit = field === 'email' ? 190 : 60;
        for (const n of [limit - 1, limit, limit + 1]) {
            await t.test(field + ' length ' + n + (n > limit ? ' rejects 400/409' : ' accepts 201/200'), async () => {
                const firstName = field === 'first' ? supplementary.repeat(n) : 'Sam';
                const lastName = field === 'last' ? 'Al ' + arabic.repeat(n - 3) : '';
                const fullName = (firstName + ' ' + lastName).trim();
                const email = field === 'email' ? address(n) : randomUUID() + '@example.invalid';
                if (field === 'email') assert.equal(email.length, n);
                if (n <= limit) {
                    const who = await buyer(email, fullName);
                    await request('profile/me', who.token, 200, { fullName });
                    await add(who);
                    assert.deepEqual(await state(who), one);
                    assert.deepEqual(await row('SELECT first_name,last_name,email FROM customers WHERE email=?', [email]),
                        { first_name: firstName, last_name: lastName, email });
                    return;
                }
                const rejected = await request('auth/register', null, 400, { email, password, fullName });
                assert.match(rejected.message, new RegExp(String(limit)));
                const who = await buyer();
                if (field !== 'email') await request('profile/me', who.token, 400, { fullName });
                await db.execute('UPDATE mh_accounts SET full_name=?,email=? WHERE id=?', [fullName, email, who.id]);
                who.email = email;
                who.token = (await request('auth/login', null, 200, { email, password })).token;
                const failure = await add(who, 1, 101, 409);
                assert.match(failure.message, field === 'email' ? /190.*support/ : /profile.*60/);
                assert.deepEqual(await state(who), empty);
                assert.equal(await redis.exists(cartKey(who)), 0);
                if (field !== 'email') {
                    await request('profile/me', who.token, 200, { fullName: 'Corrected Name' });
                    await add(who);
                    assert.deepEqual(await state(who), one);
                }
            });
        }
    }

    await t.test('Existing store link survives a legacy oversized name and email', async () => {
        const who = await buyer();
        await add(who);
        await db.execute('UPDATE mh_accounts SET full_name=?,email=? WHERE id=?',
            [arabic.repeat(61), address(192), who.id]);
        who.token = (await request('auth/login', null, 200, { email: address(192), password })).token;
        assert.equal((await add(who)).cart.totalItems, 2);
        assert.deepEqual(await state(who), one);
    });

    await t.test('No provision on registration, read, invalid requests or disallowed store', async () => {
        assert.deepEqual(await state(first), empty);
        assert.equal((await request('cart/1', first.token, 200)).totalItems, 0);
        await add({}, 1, 101, 401);
        await add(first, 2, 201, 403);
        await add(first, 1, 201, 404);
        await add(first, 1, 9999, 404);
        await add(first, 1, 105, 409, randomUUID(), 2);
        await add(first, 1, 101, 400, 'short');
        await add(first, 1, 101, 400, randomUUID(), 0);
        await request('cart/1/items', first.token, 400, { customerId: 1, productId: 101, quantity: 1 });
        await db.query('UPDATE products SET is_active=0 WHERE id=104');
        await add(first, 1, 104, 404);
        await db.query("INSERT INTO stores VALUES(3,2,'Outside','outside','SAR',NOW())");
        await db.query('INSERT INTO mh_store_access(store_id) VALUES(3)');
        await add(first, 3, 201, 403);
        await db.query("INSERT INTO products (tenant_id,store_id,sku,title,category,price,stock_qty,created_at) VALUES (2,3,'DENY','Closed','test',1,5,NOW())");
        const { id } = await row('SELECT id FROM products WHERE store_id=3');
        await add(first, 3, id, 403);
        for (const store of [1, 2, 3]) assert.deepEqual(await state(first, store), empty);
        assert.equal(await redis.exists(cartKey(first)), 0);
    });

    await t.test('Provision, reuse, checkout, replay, order ownership and second store', async () => {
        await add(first);
        assert.deepEqual(await state(first), one);
        const original = await row('SELECT customer_id FROM mh_customer_links WHERE account_id=? AND store_id=1', [first.id]);
        const revision = await redis.hGet(cartKey(first), '@revision');
        assert.ok(revision);
        assert.equal((await add(first)).cart.totalItems, 2);
        assert.notEqual(await redis.hGet(cartKey(first), '@revision'), revision);
        assert.deepEqual(await state(first), one);
        const quote = await request('stores/1/checkout/quote', first.token, 200, {});
        const key = randomUUID();
        const submit = () => request('stores/1/checkout', first.token, 201, { shippingCity: 'Nablus',
            shippingCountry: 'PS', payment: { method: 'cod' }, cartFingerprint: quote.cartFingerprint }, key);
        const saved = await submit();
        assert.equal((await submit()).orderId, saved.orderId);
        assert.equal(await redis.exists(cartKey(first)), 0);
        const order = await row(`SELECT o.customer_id, o.store_id, o.tenant_id, p.status
            FROM orders o JOIN payments p ON p.checkout_order_id=o.id WHERE o.id=?`, [saved.orderId]);
        assert.deepEqual(order, { ...original, store_id: 1, tenant_id: 1, status: 'unpaid' });
        const list = await request('stores/1/customer-orders', first.token, 200);
        assert.deepEqual(list.orders.map(o => o.id), [saved.orderId]);
        await request('stores/1/customer-orders/241', first.token, 404);
        await db.query('UPDATE mh_store_access SET is_active=1 WHERE store_id=2');
        await add(first, 2, 201);
        assert.deepEqual(await state(first, 2), one);
        assert.equal((await row('SELECT COUNT(DISTINCT customer_id) AS n FROM mh_customer_links WHERE account_id=?', [first.id])).n, 2);
        await request('stores/2/customer-orders/' + saved.orderId, first.token, 404);
    });

    await t.test('Disabled, reactivated and merchant accounts cannot use an old login to provision', async () => {
        const who = await buyer();
        await db.execute('UPDATE mh_accounts SET is_active=0 WHERE id=?', [who.id]);
        await add(who, 1, 101, 403);
        await db.execute('UPDATE mh_accounts SET is_active=1 WHERE id=?', [who.id]);
        await add(who, 1, 101, 401);
        await db.execute("UPDATE mh_accounts SET role='merchant' WHERE id=?", [who.id]);
        const seller = await request('auth/login', null, 200, { email: who.email, password });
        await add(seller, 1, 101, 403);
        assert.deepEqual(await state(who), empty);
    });

    await t.test('A historical email collision never grants ownership', async () => {
        const who = await buyer('checkout@example.invalid');
        await add(who, 1, 101, 409);
        await request('stores/1/customer-orders/241', who.token, 403);
        assert.deepEqual(await state(who), { ...empty, customers: 1 });
        assert.equal((await row('SELECT customer_id FROM orders WHERE id=241')).customer_id, 1);
    });

    await t.test('A real Redis type failure after SQL commit and a lost response can be retried', async () => {
        const who = await buyer();
        const key = randomUUID();
        const k = cartKey(who);
        await redis.set(k, 'wrong-type', { EX: 30 });
        await add(who, 1, 101, 503, key);
        assert.deepEqual(await state(who), one);
        await redis.del(k);
        await add(who, 1, 101, 200, key);
        const revision = await redis.hGet(k, '@revision');
        await add(who, 1, 101, 200, key);
        await add(who, 1, 102, 409, key);
        assert.equal(await redis.hGet(k, '@revision'), revision);
        assert.equal(await redis.hGet(k, '101'), '1');
        assert.deepEqual(await state(who), one);
    });

    await t.test('Link write failure rolls the new customer back', async sub => {
        const who = await buyer();
        const acquire = pool.getConnection.bind(pool);
        let injected = false;
        sub.mock.method(pool, 'getConnection', async () => {
            const connection = await acquire();
            const execute = connection.execute.bind(connection);
            connection.execute = async (statement, params) => {
                if (/^INSERT INTO mh_customer_links/.test(statement)) {
                    injected = true;
                    return execute(statement, [params[0], params[1], '99999999']);
                }
                return execute(statement, params);
            };
            return connection;
        });
        await add(who, 1, 101, 500);
        assert.ok(injected);
        assert.deepEqual(await state(who), empty);
        assert.equal(await redis.exists(cartKey(who)), 0);
    });

    await t.test('A competing trusted link wins without creating another customer', async () => {
        const who = await buyer();
        const { createProvisioning } = require('../../../src/repositories/customer-provisioning');
        const { provision } = createProvisioning(pool, new Set(['1:1']));
        // The request observed no mapping. A trusted writer then commits before the lock.
        await db.execute("INSERT INTO customers (tenant_id,store_id,email,first_name,last_name,country_code,created_at) VALUES (1,1,?,'Trusted','Identity','PS',NOW())", [who.email]);
        await db.execute('INSERT INTO mh_customer_links VALUES (?,1,LAST_INSERT_ID())', [who.id]);
        await provision(who.id, '1', '101', '0', 1);
        assert.deepEqual(await state(who), one);
        await db.execute('UPDATE mh_accounts SET is_active=0 WHERE id=?', [who.id]);
        await db.execute('UPDATE mh_accounts SET is_active=1 WHERE id=?', [who.id]);
        await assert.rejects(provision(who.id, '2', '201', '0', 1), { statusCode: 403 });
        assert.deepEqual(await state(who, 2), empty);
    });

    await t.test('Eight concurrent first adds serialize on the same account', async () => {
        const who = await buyer();
        await db.beginTransaction();
        await db.execute('SELECT id FROM mh_accounts WHERE id=? FOR UPDATE', [who.id]);
        let workers = 0;
        const start = performance.now();
        const requests = Promise.allSettled(Array.from({ length: 8 }, () => add(who)));
        try {
            for (let i = 0; i < 100 && workers < 8; i++) {
                await sleep(25);
                const [[waits]] = await db.query(`SELECT COUNT(DISTINCT w.REQUESTING_THREAD_ID) AS n
                    FROM performance_schema.data_lock_waits w JOIN performance_schema.data_locks d
                    ON d.ENGINE_LOCK_ID=w.REQUESTING_ENGINE_LOCK_ID AND d.ENGINE=w.ENGINE
                    WHERE d.OBJECT_SCHEMA=DATABASE() AND d.OBJECT_NAME='mh_accounts'`);
                workers = waits.n;
            }
        } finally { await db.rollback(); }
        const results = await requests;
        const elapsedMs = performance.now() - start;
        for (const result of results) if (result.status === 'rejected') throw result.reason;
        assert.equal(workers, 8);
        assert.deepEqual(await state(who), one);
        assert.equal(await redis.hGet(cartKey(who), '101'), '8');
        assert.equal((await request('cart/1', who.token, 200)).totalItems, 8);
        console.log(JSON.stringify({ workers, http200: results.length, elapsedMs, ...await state(who), quantity: 8 }));
    });

    await t.test('Different accounts and stores provision independently', async () => {
        const buyers = await Promise.all(Array.from({ length: 4 }, () => buyer()));
        await Promise.all(buyers.flatMap(w => [add(w), add(w, 2, 201)]));
        for (const who of buyers) {
            for (const store of [1, 2]) assert.deepEqual(await state(who, store), one);
            assert.equal((await request('stores/1/customer-orders', who.token, 200)).orders.length, 0);
        }
    });

    await t.test('Paired first and repeat HTTP timings and SQL statement counts', async sub => {
        let calls = [];
        const acquire = pool.getConnection.bind(pool);
        sub.mock.method(pool, 'getConnection', async () => {
            const db = await acquire();
            for (const method of ['query', 'execute']) {
                const original = db[method].bind(db);
                db[method] = (statement, ...args) => {
                    calls.push(statement.trim().split(/\s+/)[0]);
                    return original(statement, ...args);
                };
            }
            return db;
        });
        for (let i = 0; i < 10; i++) {
            const who = await buyer();
            const sample = { pair: i + 1 };
            for (const phase of ['first', 'repeat']) {
                calls = [];
                const start = performance.now();
                await add(who);
                sample[phase] = { ms: performance.now() - start, transactionSql: calls };
            }
            assert.deepEqual(await state(who), one);
            assert.equal(sample.first.transactionSql.length, 7);
            assert.equal(sample.repeat.transactionSql.length, 0);
            console.log(JSON.stringify(sample));
        }
        const { orphans } = await row(`SELECT COUNT(*) AS orphans FROM customers c
            LEFT JOIN mh_customer_links l ON l.customer_id=c.id
            WHERE c.id>2 AND l.account_id IS NULL`);
        assert.equal(orphans, 0);
        console.log(JSON.stringify({ orphans }));
    });
});
