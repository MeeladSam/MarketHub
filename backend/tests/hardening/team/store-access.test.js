const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { join } = require('node:path');
const { openLab, assertLabRedis } = require('../environment/lab-guard');
const { runSqlFile } = require('../environment/sql-files');
const { hashPassword } = require('../../../src/utils/password');

test('Store Access controls Merchant Orders on an existing session', async t => {
    await assertLabRedis();
    const db = await openLab();
    t.after(() => db.end());
    await runSqlFile(db, join(__dirname, '../../integration/merchant-orders-fixture.sql'));
    await db.query("INSERT INTO stores VALUES (3,1,'Third','third','SAR',NOW())");
    await db.query('INSERT INTO mh_store_access(store_id) VALUES (1),(2),(3)');
    Object.assign(process.env, {
        MARKETHUB_IDENTITY_SCHEMA: 'proposed-v1', CHECKOUT_IDEMPOTENCY_ENABLED: 'true',
        REDIS_URL: process.env.MARKETHUB_TEST_REDIS_URL, MARKETHUB_REDIS_PREFIX: 'markethub:access:' + randomUUID()
    });
    const { app, close } = await require('../../../src/composition').composeApplication();
    const server = app.listen(0, '127.0.0.1');
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await close();
    });
    await once(server, 'listening');
    const api = 'http://127.0.0.1:' + server.address().port + '/api/';
    async function request(token, path, expected, method = 'GET', data) {
        const response = await fetch(api + path, {
            method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
            body: JSON.stringify(data)
        });
        assert.equal(response.status, expected, method + ' ' + path + ' returned ' + response.status);
        return response.json();
    }

    const password = randomUUID() + 'Aa1!';
    const hash = await hashPassword(password);
    async function login(role) {
        const email = randomUUID() + '@example.invalid';
        const [row] = await db.execute('INSERT INTO mh_accounts(email,full_name,password_hash,role) VALUES (?,?,?,?)',
            [email, 'Lab account', hash, role]);
        const { token } = await request(null, 'auth/login', 200, 'POST', { email, password });
        return { id: row.insertId, token };
    }
    const admin = await login('admin');
    const merchant = await login('merchant');
    const customer = await login('customer');
    const read = 'orders:read';
    const fulfill = 'orders:fulfill';
    const payload = permissions => ({ merchantId: merchant.id, storeId: 1, permissions });
    const grant = permissions => request(admin.token, 'store-access', 201, 'POST', payload(permissions));
    const revokePath = 'store-access/' + merchant.id + '/1';
    const revoke = () => request(admin.token, revokePath, 200, 'DELETE');
    const orders = store => 'stores/' + store + '/merchant-orders';
    const get = (path, status) => request(merchant.token, path, status);
    const patch = (path, status) => request(merchant.token, path + '/status', status, 'PATCH',
        { expectedStatus: 'paid', status: 'fulfilled' });
    async function permissions(store = 1) {
        const [rows] = await db.execute(
            'SELECT permission FROM mh_store_grants WHERE account_id=? AND store_id=?', [merchant.id, store]);
        return rows.map(row => row.permission).sort();
    }
    async function commerceState() {
        const state = {};
        for (const table of ['orders', 'order_items', 'payments', 'products', 'inventory_movements', 'product_sync_outbox']) {
            state[table] = (await db.query('SELECT * FROM ' + table + ' ORDER BY id'))[0];
        }
        return state;
    }
    async function denied(path, status) {
        const before = await commerceState();
        await patch(path, status);
        assert.deepEqual(await commerceState(), before);
    }

    // Model a pre-existing merchant grant outside the new admin UI.
    await db.execute('INSERT INTO mh_store_grants VALUES (?,2,?)', [merchant.id, read]);
    await t.test('admin endpoints require authentication and reject non-admin mutations', async () => {
        await request(null, 'store-access', 401);
        await request(admin.token, 'store-access', 200);
        await request(admin.token, 'merchant-access', 200);
        for (const actor of [customer, merchant]) {
            await request(actor.token, 'merchant-access', 403);
            await request(actor.token, 'store-access', 403, 'POST', payload([read]));
            await request(actor.token, 'store-access/' + merchant.id + '/2', 403, 'DELETE');
        }
        assert.deepEqual(await permissions(), []);
        assert.deepEqual(await permissions(2), [read]);
    });

    await t.test('no grant denies both actions while the existing store remains readable', async () => {
        await get(orders(2) + '/303', 200);
        await get(orders(1), 403);
        await get(orders(1) + '/301', 403);
        await denied(orders(1) + '/301', 403);
    });
    await t.test('duplicate and concurrent read grants allow only reads', async () => {
        await Promise.all([grant([read]), grant([read]), grant([read])]);
        await grant([read]);
        assert.deepEqual(await permissions(), [read]);
        await get(orders(1), 200);
        assert.equal((await get(orders(1) + '/301', 200)).nextStatus, null);
        await denied(orders(1) + '/301', 403);
        await revoke();
    });
    await t.test('fulfillment alone returns only id and status', async () => {
        await grant([fulfill]);
        await get(orders(1), 403);
        await get(orders(1) + '/301', 403);
        assert.deepEqual(await patch(orders(1) + '/301', 200), { id: 301, status: 'fulfilled' });
    });
    await t.test('additive grants allow both actions within the selected store only', async () => {
        await grant([read]);
        assert.deepEqual(await permissions(), [fulfill, read]);
        await get(orders(1), 200);
        assert.equal((await get(orders(1) + '/302', 200)).nextStatus, 'fulfilled');
        await get(orders(3), 403);
        await denied(orders(3) + '/302', 403);
        await get(orders(1) + '/303', 404);
        await denied(orders(1) + '/303', 404);
        await denied(orders(2) + '/303', 403);
        assert.equal((await patch(orders(1) + '/302', 200)).status, 'fulfilled');
    });
    await t.test('grant and revoke serialize, then revocation leaves the other store intact', async () => {
        const [, removed] = await Promise.all([grant(['products:read']), revoke()]);
        // Either serial order is valid. Check the next request after both transactions finish.
        assert.ok([2, 3].includes(removed.data.revokedCount));
        assert.deepEqual(await permissions(), removed.data.revokedCount === 3 ? [] : ['products:read']);
        await grant([read, fulfill]);
        await get(orders(1), 200);
        await revoke();
        assert.deepEqual(await permissions(), []);
        await get(orders(1), 403);
        await denied(orders(1) + '/301', 403);
        assert.deepEqual(await permissions(2), [read]);
        await get(orders(2) + '/303', 200);
    });
});
