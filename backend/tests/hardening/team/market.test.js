const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { openLab, assertLabRedis } = require('../environment/lab-guard');
const { hashPassword } = require('../../../src/utils/password');

test('Merchant inventory, checkout, payment analytics and partition scope', async t => {
    await assertLabRedis();
    const sql = await openLab();
    t.after(() => sql.end());
    Object.assign(process.env, {
        MARKETHUB_IDENTITY_SCHEMA: 'proposed-v1', CHECKOUT_IDEMPOTENCY_ENABLED: 'true',
        REDIS_URL: process.env.MARKETHUB_TEST_REDIS_URL, PRODUCT_INDEX_ENABLED: 'true',
        PARTITIONED_EVENTS_ENABLED: 'true', MARKETHUB_REDIS_PREFIX: 'markethub:team:' + randomUUID()
    });
    const { app, close } = await require('../../../src/composition').composeApplication();
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await close();
    });
    async function call(path, token, status = 200, method = 'GET', data, key) {
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
            method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token,
                ...(key && { 'Idempotency-Key': key }) }, body: JSON.stringify(data)
        });
        const result = await response.json();
        assert.equal(response.status, status, path + ' ' + (result.message || ''));
        return result;
    }
    const password = 'Test!' + randomUUID() + 'B9';
    const hash = await hashPassword(password);
    async function account(role) {
        const email = randomUUID() + '@example.invalid';
        const [row] = await sql.execute('INSERT INTO mh_accounts(email, full_name, password_hash, role) VALUES (?, ?, ?, ?)',
            [email, 'Synthetic account', hash, role]);
        const { token } = await call('auth/login', '', 200, 'POST', { email, password });
        return { id: row.insertId, token };
    }
    const seller = await account('merchant');
    const buyer = await account('customer');
    await sql.query('INSERT IGNORE INTO mh_store_access VALUES (1,1),(2,1)');
    const [customer] = await sql.execute("INSERT INTO customers(tenant_id,store_id,email,first_name,last_name,country_code,created_at) VALUES(1,1,?,'Test','Buyer','PS',NOW())", [randomUUID()+'@example.invalid']);
    await sql.execute('INSERT INTO mh_customer_links VALUES (?,1,?)', [buyer.id, customer.insertId]);
    const products = 'stores/1/products';
    const dashboard = 'stores/1/analytics/dashboard';
    const item = { sku: randomUUID(), title: 'Integrated item', category: 'Lab', price: '4.50', stockQty: 4 };
    const grant = permission => sql.execute('INSERT INTO mh_store_grants VALUES (?,1,?)', [seller.id, permission]);
    const merchant = (path, ...args) => call(path, seller.token, ...args);
    const shop = (path, ...args) => call(path, buyer.token, ...args);
    await t.test('Deny customer, missing write grant, foreign store, tenant and product', async () => {
        await shop(products, 403);
        await merchant(products, 403);
        await grant('products:read');
        await merchant(products, 403, 'POST', item);
        await grant('products:write');
        await grant('analytics:read');
        await merchant('stores/2/products', 403);
        await merchant(products, 400, 'POST', { ...item, tenantId: 2 });
        await merchant(products + '/201', 404, 'DELETE');
        await merchant(products, 400, 'POST', { ...item, stockQty: true });
    });
    const id = (await merchant(products, 201, 'POST', item)).data;
    const product = products + '/' + id;
    const adjust = (quantityChange, status = 200, key = randomUUID()) => merchant(product + '/stock', status, 'POST',
        { quantityChange, reason: 'Merchant adjustment' }, key);
    const metadata = { sku: item.sku, title: 'Updated item', category: item.category, price: '5.50', isActive: true };
    async function state() {
        const [[row]] = await sql.execute(`SELECT stock_qty AS units, is_active AS active,
            (SELECT COUNT(*) FROM inventory_movements WHERE product_id=p.id) AS movements,
            (SELECT COUNT(*) FROM product_sync_outbox WHERE product_id=p.id) AS events
            FROM products p WHERE id=?`, [id]);
        return row;
    }
    const receipts = async key => {
        const [[row]] = await sql.execute(
            'SELECT COUNT(*) AS n FROM inventory_adjustment_requests WHERE request_key=?', [key]);
        return Number(row.n);
    };
    await t.test('Adjustment authorization precedes receipt creation and replay', async () => {
        const key = randomUUID();
        const before = await state();
        const body = { quantityChange: 1, reason: 'Merchant adjustment' };
        await shop(product + '/stock', 403, 'POST', body, key);
        await merchant('stores/2/products/' + id + '/stock', 403, 'POST', body, key);
        await merchant(products + '/201/stock', 404, 'POST', body, key);
        await adjust(1, 400, 'short');
        assert.equal(await receipts(key), 0);
        assert.deepEqual(await state(), before);
    });
    await t.test('Stock deltas reconcile and invalid changes leave no movement or outbox record', async () => {
        assert.ok((await merchant(products)).data.some(row => row.id === id));
        await shop(products + '/movements', 403);
        await merchant(products + '?before=bad', 400);
        assert.ok((await merchant(products + '?before=' + id)).data.every(row => row.id < id));
        const summary = (await merchant(products + '/summary')).data;
        await adjust(3);
        assert.equal(Number((await merchant(products + '/summary')).data.totalUnits), Number(summary.totalUnits) + 3);
        const movements = (await merchant(products + '/movements')).data;
        assert.ok(movements.some(row => row.product_id === id && row.quantity_change === 3));
        await adjust(-2);
        for (const n of [0, 1.5, '1', true]) await adjust(n, 400);
        const key = randomUUID();
        const rejected = await adjust(-6, 409, key);
        assert.equal(rejected.code, 'ADJUSTMENT_REJECTED');
        assert.equal(await receipts(key), 0);
        await merchant(product, 400, 'PUT', { ...metadata, stockQty: 99 });
        assert.deepEqual(await state(), { units: 5, active: 1, movements: 3, events: 4 });
    });
    await t.test('Failure after movement insert rolls back product, movement and trigger effects', async () => {
        const pool = require('../../../src/config/database');
        const original = pool.getConnection;
        pool.getConnection = async function () {
            const connection = await original.call(pool);
            const query = connection.query.bind(connection);
            connection.query = async (statement, args) => {
                const result = await query(statement, args);
                if (String(statement).includes('INSERT INTO inventory_movements')) throw new Error('Injected rollback');
                return result;
            };
            return connection;
        };
        const key = randomUUID();
        try { await adjust(2, 500, key); } finally { pool.getConnection = original; }
        assert.equal(await receipts(key), 0);
        assert.deepEqual(await state(), { units: 5, active: 1, movements: 3, events: 4 });
    });
    const add = (status = 200) => shop('cart/1/items', status, 'POST', { productId: id, quantity: 1 });
    const quote = (status = 200) => shop('stores/1/checkout/quote', status, 'POST');
    const checkout = (q, key, status = 201) => shop('stores/1/checkout', status, 'POST', {
        shippingCity: 'Nablus', shippingCountry: 'PS', cartFingerprint: q.cartFingerprint, payment: { method: 'cod' }
    }, key);
    let orderId;
    await t.test('Price and currency invalidate old quotes, checkout and stock adjustment serialize', async () => {
        await add();
        const prior = await quote();
        await merchant(product, 200, 'PUT', metadata);
        assert.equal((await checkout(prior, randomUUID(), 409)).code, 'STALE_QUOTE');
        const current = await quote();
        await sql.query("UPDATE stores SET currency='EUR' WHERE id=1");
        try { assert.equal((await checkout(current, randomUUID(), 409)).code, 'STALE_QUOTE'); }
        finally { await sql.query("UPDATE stores SET currency='SAR' WHERE id=1"); }
        const key = randomUUID();
        const [order] = await Promise.all([checkout(current, key), adjust(2)]);
        orderId = order.orderId;
        assert.equal((await checkout(current, key)).orderId, orderId);
        assert.deepEqual(await state(), { units: 6, active: 1, movements: 5, events: 7 });
    });
    await t.test('Archive blocks new carts and saved quotes while history and keys survive', async () => {
        await add();
        const q = await quote();
        await merchant(product, 200, 'DELETE');
        await merchant(product, 200, 'PUT', { ...metadata, isActive: undefined, title: 'Amended' });
        assert.equal((await state()).active, 0);
        await add(404);
        await quote(409);
        await checkout(q, randomUUID(), 409);
        await shop('stores/1/customer-orders/' + orderId);
        assert.equal((await state()).active, 0);
        await merchant(product, 200, 'PUT', metadata);
        await quote();
    });
    await t.test('Captured COD reconciles to independent SQL across historical attempts and currencies', async () => {
        async function revenue() {
            const [[row]] = await sql.query(`WITH ranked AS (
                SELECT order_id, currency, amount, status, ROW_NUMBER() OVER
                (PARTITION BY order_id ORDER BY (checkout_order_id IS NOT NULL) DESC, id DESC) AS rn
                FROM payments WHERE tenant_id=1)
                SELECT COALESCE(SUM(p.amount),0) AS amount FROM orders o JOIN ranked p ON o.id=p.order_id
                WHERE rn=1 AND o.tenant_id=1 AND o.store_id=1 AND p.status='captured' AND o.currency=p.currency
                AND o.currency=(SELECT currency FROM stores WHERE id=1) AND o.status NOT IN ('cancelled','refunded')
                AND o.created_at >= UTC_DATE() - INTERVAL 29 DAY AND o.created_at < UTC_DATE() + INTERVAL 1 DAY`);
            const measured = Number((await merchant(dashboard)).data.overview.totalRevenue);
            assert.equal(measured, Number(row.amount));
            return measured;
        }
        const before = await revenue();
        await grant('orders:fulfill');
        let expectedStatus = 'pending';
        for (const status of ['confirmed', 'processing', 'shipped', 'delivered']) {
            await merchant('stores/1/merchant-orders/' + orderId + '/status', 200, 'PATCH',
                { expectedStatus, status, cashCollected: status === 'delivered' });
            expectedStatus = status;
        }
        assert.equal(await revenue(), before + 5.5);
        await sql.query("UPDATE stores SET currency='EUR' WHERE id=1");
        try { assert.equal(await revenue(), 0); }
        finally { await sql.query("UPDATE stores SET currency='SAR' WHERE id=1"); }
        const [[payments]] = await sql.query('SELECT COUNT(*) AS n FROM payments WHERE order_id=241');
        assert.equal(payments.n, 2);
    });
    await t.test('F04: concurrent same-key adjustments execute exactly once', async () => {
        const before = await state();
        const key = randomUUID();

        await merchant(product + '/stock', 400, 'POST', {
            quantityChange: 1, reason: 'Missing key'
        });

        assert.deepEqual(await state(), before);

        const responses = await Promise.all(
            Array.from({ length: 8 }, () => adjust(1, 200, key))
        );

        for (const response of responses) {
            assert.deepEqual(response.data, responses[0].data);
        }

        const after = await state();

        assert.equal(after.units, before.units + 1);
        assert.equal(after.movements, before.movements + 1);
        assert.equal(after.events, before.events + 1);

        const [[receipt]] = await sql.execute(
            `SELECT COUNT(*) AS n
             FROM inventory_adjustment_requests
             WHERE tenant_id=1 AND store_id=1
             AND account_id=? AND request_key=?
             AND response_json IS NOT NULL`,
            [seller.id, key]
        );

        assert.equal(Number(receipt.n), 1);

        await adjust(2, 409, key);
        assert.deepEqual(await state(), after);

        await adjust(1, 200, key);
        assert.deepEqual(await state(), after);

        await sql.execute("DELETE FROM mh_store_grants WHERE account_id=? AND store_id=1 AND permission='products:write'", [seller.id]);
        try { await adjust(1, 403, key); } finally { await grant('products:write'); }
        assert.deepEqual(await state(), after);
        assert.equal(await receipts(key), 1);
        console.log('F04: 8 concurrent requests, 1 mutation, 1 receipt, conflict rejected');
    });

    await t.test('Partition selection across a year boundary and tenant-filtered dashboard', async () => {
        const sync = process.env.MARKETHUB_TEST_EVENT_SYNC === '1';
        const target = sync ? 'events' : 'events_partitioned';
        await sql.query(`INSERT INTO ${target} (id,tenant_id,store_id,event_type,occurred_at) VALUES (1011,1,1,'visit','2025-12-31'),
            (1012,1,1,'visit','2026-01-01'),(1013,2,2,'visit','2026-01-01')`);
        if (sync) await sql.query('CALL sync_partitioned_events()');
        const data = await merchant(dashboard + '?startDate=2025-12-31&endDate=2026-01-01');
        assert.deepEqual(data.data.events, [{ eventType: 'visit', total: 2 }]);
        for (const [start, partitions] of [['2026-01-01','p2026'], ['2025-12-31','p2025,p2026']]) {
            const [[plan]] = await sql.query(`EXPLAIN SELECT event_type,COUNT(*) FROM events_partitioned
                WHERE tenant_id=1 AND store_id=1 AND occurred_at>=? AND occurred_at<'2026-01-02' GROUP BY event_type`, [start]);
            assert.equal(plan.partitions, partitions);
        }
    });
});
