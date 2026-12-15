const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { openLab, assertLabRedis } = require('../environment/lab-guard');

test('Analytics authentication and tenant isolation', async (suite) => {
    await assertLabRedis();
    const sql = await openLab();
    suite.after(() => sql.end());

    process.env.MARKETHUB_IDENTITY_SCHEMA = 'proposed-v1';
    process.env.CHECKOUT_IDEMPOTENCY_ENABLED = 'true';
    process.env.REDIS_URL = process.env.MARKETHUB_TEST_REDIS_URL;
    process.env.MARKETHUB_REDIS_PREFIX = 'markethub:analytics:' + randomUUID();

    const { composeApplication } = require('../../../src/composition');
    const { hashPassword } = require('../../../src/utils/password');

    const { app, close } = await composeApplication();
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');

    suite.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await close();
    });

    const base = 'http://127.0.0.1:' + server.address().port + '/api';
    const password = 'Fixture' + randomUUID() + '1!';

    async function call(path, status, token, body) {
        const response = await fetch(base + path, {
            method: body ? 'POST' : 'GET',
            headers: {
                ...(token ? { Authorization: 'Bearer ' + token } : {}),
                ...(body ? { 'Content-Type': 'application/json' } : {})
            },
            body: body ? JSON.stringify(body) : undefined
        });

        const raw = await response.text();
        assert.equal(response.status, status, path + ': ' + raw);
        return {
            data: JSON.parse(raw),
            headers: response.headers
        };
    }

    async function account(role) {
        const email = randomUUID() + '@example.invalid';

        const [record] = await sql.execute(
            'INSERT INTO mh_accounts (email,full_name,password_hash,role) VALUES (?,?,?,?)',
            [email, 'Analytics fixture', await hashPassword(password), role]
        );

        const result = await call('/auth/login', 200, null, {
            email,
            password
        });

        return {
            id: record.insertId,
            token: result.data.token
        };
    }

    await sql.execute(
        'INSERT IGNORE INTO mh_store_access (store_id) VALUES (1),(2)'
    );

    const merchant = await account('merchant');
    const customer = await account('customer');

    const path = '/stores/1/analytics/dashboard';
    const otherPath = '/stores/2/analytics/dashboard';

    await suite.test('Reject anonymous access', async () => {
        await call(path, 401);
    });

    await suite.test('Reject invalid token', async () => {
        await call(path, 401, 'invalid');
    });

    await suite.test('Reject customer role', async () => {
        await call(path, 403, customer.token);
    });

    await suite.test('Orders permission does not grant analytics access', async () => {
        await sql.execute(
            "INSERT INTO mh_store_grants VALUES (?,1,'orders:read')",
            [merchant.id]
        );

        await call(path, 403, merchant.token);
    });

    await suite.test('Allow explicitly authorized merchant', async () => {
        await sql.execute(
            "INSERT INTO mh_store_grants VALUES (?,1,'analytics:read')",
            [merchant.id]
        );

        const result = await call(path, 200, merchant.token);

        assert.equal(result.data.success, true);
        assert.ok(result.data.data.overview);
        assert.ok(Array.isArray(result.data.data.trend));
        assert.ok(Array.isArray(result.data.data.topProducts));
        assert.ok(Array.isArray(result.data.data.statuses));
        assert.equal(result.headers.get('cache-control'), 'no-store');
    });

    await suite.test('Reject cross-store access', async () => {
        await call(otherPath, 403, merchant.token);
    });

    await suite.test('Reject conflicting tenant identifier', async () => {
        await call(path + '?tenantId=2', 400, merchant.token);
    });

    await suite.test('Reject invalid reporting dates', async () => {
        await call(path + '?startDate=invalid', 400, merchant.token);
    });

    await suite.test('Revoked analytics permission blocks existing session', async () => {
        await sql.execute(
            "DELETE FROM mh_store_grants WHERE account_id=? AND store_id=1 AND permission='analytics:read'",
            [merchant.id]
        );

        await call(path, 403, merchant.token);
    });
});