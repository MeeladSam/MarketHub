const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { openLab, assertLabRedis } = require('../environment/lab-guard');
const { hashPassword } = require('../../../src/utils/password');
const { createAuthService } = require('../../../src/services/auth.service');
const { createIdentityRepository } = require('../../../src/repositories/identity.repository');
const { verifyToken } = require('../../../src/utils/token');

test('Persistent account revocation with real Redis sessions', async t => {
    await assertLabRedis();
    const sql = await openLab();
    t.after(() => sql.end());
    Object.assign(process.env, {
        MARKETHUB_IDENTITY_SCHEMA: 'proposed-v1', CHECKOUT_IDEMPOTENCY_ENABLED: 'true',
        REDIS_URL: process.env.MARKETHUB_TEST_REDIS_URL,
        MARKETHUB_REDIS_PREFIX: 'markethub:revocation:' + randomUUID()
    });
    const { composeApplication } = require('../../../src/composition');
    const { app, close } = await composeApplication();
    const listener = app.listen(0, '127.0.0.1');
    await once(listener, 'listening');
    t.after(async () => {
        await new Promise(resolve => listener.close(resolve));
        await close();
    });
    const password = 'Synthetic!' + randomUUID() + 'A1';
    const hash = await hashPassword(password);
    async function account(role) {
        const email = randomUUID() + '@example.invalid';
        const [row] = await sql.execute('INSERT INTO mh_accounts(email, full_name, password_hash, role) VALUES (?, ?, ?, ?)',
            [email, 'Synthetic account', hash, role]);
        return { id: String(row.insertId), email };
    }
    async function request(path, token, expected, method = 'GET', data) {
        const result = await fetch('http://127.0.0.1:' + listener.address().port + '/api/' + path, {
            method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
            body: JSON.stringify(data)
        });
        assert.equal(result.status, expected, path);
        return result.json();
    }
    const login = async user => (await request('auth/login', '', 200, 'POST', { email: user.email, password })).token;
    const admin = await login(await account('admin'));
    const user = await account('customer');
    const independent = await login(await account('customer'));
    const change = (isActive, actor = admin, status = 200) =>
        request('accounts/' + user.id + '/status', actor, status, 'PATCH', { isActive });
    const me = (token, status) => request('accounts/me', token, status);
    const first = await login(user);
    const second = await login(user);
    const sessions = app.locals.sessionService;
    await t.test('Customers cannot change another account status', async () => {
        await change(false, independent, 403);
        await me(first, 200);
    });
    await t.test('Disable blocks both active sessions and new login', async () => {
        await change(false);
        await me(first, 403);
        await me(second, 403);
        await request('auth/login', '', 403, 'POST', { email: user.email, password });
    });
    await t.test('Reactivation never revives either JWT even with Redis keys intact', async () => {
        await change(true);
        for (const token of [first, second]) {
            await sessions.validateSession(verifyToken(token).sid, user.id);
            await me(token, 401);
        }
        await me(independent, 200);
        await me(await login(user), 200);
    });
    await t.test('Revocation wins a login paused after Redis creation', async () => {
        const { userRepository } = createIdentityRepository(require('../../../src/config/database'));
        const racing = createAuthService(userRepository, {
            ...sessions,
            async createSession(id) {
                const created = await sessions.createSession(id);
                await change(false);
                await change(true);
                return created;
            },
            async revokeSession() { throw new Error('Injected cleanup failure'); }
        });
        await assert.rejects(racing.login({ email: user.email, password }), { statusCode: 403 });
        await me(await login(user), 200);
    });
    await t.test('Redis validation failure fails closed and cannot undo SQL revocation', async () => {
        const token = await login(user);
        const validate = sessions.validateSession;
        try {
            sessions.validateSession = async () => { throw new Error('Injected session outage'); };
            await me(token, 503);
            await sql.execute('UPDATE mh_accounts SET is_active = 0 WHERE id = ?', [user.id]);
            await sql.execute('UPDATE mh_accounts SET is_active = 1 WHERE id = ?', [user.id]);
        } finally {
            sessions.validateSession = validate;
        }
        await me(token, 401);
        await me(await login(user), 200);
    });
});
