const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { openLab, assertLabRedis } = require('../environment/lab-guard');
const { hashPassword } = require('../../../src/utils/password');

test('Operations access in the composed application', async t => {
    await assertLabRedis();
    const sql = await openLab();
    t.after(() => sql.end());
    Object.assign(process.env, {
        MARKETHUB_IDENTITY_SCHEMA: 'proposed-v1', CHECKOUT_IDEMPOTENCY_ENABLED: 'true',
        REDIS_URL: process.env.MARKETHUB_TEST_REDIS_URL,
        MARKETHUB_REDIS_PREFIX: 'markethub:ops:' + randomUUID()
    });
    const { app, close } = await require('../../../src/composition').composeApplication();
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await close();
    });
    const base = 'http://127.0.0.1:' + server.address().port + '/api/';
    const password = 'Ops!' + randomUUID() + 'X1';
    const hash = await hashPassword(password);
    async function access(role, status) {
        const email = randomUUID() + '@example.invalid';
        await sql.execute("INSERT INTO mh_accounts(email,full_name,password_hash,role) VALUES (?,'Operator',?,?)",
            [email, hash, role]);
        const login = await fetch(base + 'auth/login', { method: 'POST',
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
        const { token } = await login.json();
        const response = await fetch(base + 'monitoring/dashboard', { headers: { Authorization: 'Bearer ' + token } });
        assert.equal(response.status, status);
        const data = await response.json();
        assert.doesNotMatch(JSON.stringify(data), /password|serverUuid|@example.invalid|Bearer /i);
        if (status === 200) {
            assert.equal(response.headers.get('cache-control'), 'no-store');
            assert.equal(data.data.database.status, 'connected');
            const operations = data.data.databaseOperations;
            assert.ok(operations.alerting);
            if (process.env.MONITOR_DB_ENABLED === 'true') {
                assert.equal(operations.status, 'healthy');
                assert.ok(operations.sampleCount > 0);
                assert.equal(operations.latest.server.uuid, undefined);
            }
        }
    }
    await t.test('Reject anonymous access', async () => {
        assert.equal((await fetch(base + 'monitoring/dashboard')).status, 401);
    });
    await t.test('Reject customers', () => access('customer', 403));
    await t.test('Reject ordinary merchants', () => access('merchant', 403));
    await t.test('Allow active administrators', () => access('admin', 200));
    await t.test('Failed database health probe returns only a safe disconnected state', async () => {
        const pool = require('../../../src/config/database');
        t.mock.method(pool, 'query', async () => { throw new Error('Private driver detail'); });
        const { checkDatabase } = require('../../../src/features/monitoring/monitoring.repository');
        assert.deepEqual(await checkDatabase(), { status: 'disconnected', responseTime: null });
    });
});
