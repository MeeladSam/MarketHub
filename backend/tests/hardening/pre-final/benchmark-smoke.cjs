const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { writeFile, mkdtemp, unlink, rmdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { openLab, assertLabRedis } = require('../environment/lab-guard');

async function main() {
    await assertLabRedis();
    const db = await openLab();
    let listener;
    let close;
    let dir;
    let file;
    try {
        Object.assign(process.env, { MARKETHUB_IDENTITY_SCHEMA: 'proposed-v1',
            CHECKOUT_IDEMPOTENCY_ENABLED: 'true', MARKETHUB_CUSTOMER_PROVISIONING_STORES: '1:1',
            REDIS_URL: process.env.MARKETHUB_TEST_REDIS_URL, MARKETHUB_REDIS_PREFIX: 'mh:bench:' + randomUUID() });
        const { app, close: release } = await require('../../../src/composition').composeApplication();
        close = release;
        listener = app.listen(0, '127.0.0.1');
        await once(listener, 'listening');
        const baseUrl = 'http://127.0.0.1:' + listener.address().port;
        const email = randomUUID() + '@example.invalid';
        const password = 'Demo-' + randomUUID();
        async function request(route, payload, token, status) {
            const r = await fetch(baseUrl + '/api/' + route, { method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(token && {Authorization: 'Bearer ' + token}) },
                body: JSON.stringify(payload) });
            assert.equal(r.status, status);
            return r.json();
        }
        const [[{ stock_qty: before }]] = await db.query('SELECT stock_qty FROM products WHERE id=103');
        assert.equal(before, 10, 'Use an unused checkout fixture');
        await db.query('INSERT IGNORE INTO mh_store_access(store_id) VALUES (1)');
        await request('auth/register', { email, password, fullName: 'Benchmark Fixture' }, null, 201);
        const { token } = await request('auth/login', { email, password }, null, 200);
        await request('cart/1/items', { productId: 103, quantity: 1 }, token, 200);
        const [[{ version }]] = await db.query('SELECT VERSION() AS version');
        dir = await mkdtemp(path.join(tmpdir(), 'mh-performance-'));
        file = path.join(dir, 'manifest.json');
        await writeFile(file, JSON.stringify({ baseUrl, dataset: 'synthetic', mysqlVersion: version, scenarios: [
            { name: 'health', path: '/api/health', samples: 10, warmup: 2 },
            { name: 'checkout', path: '/api/stores/1/checkout', samples: 10, warmup: 0,
                tokenEnv: 'MARKETHUB_BENCH_TOKEN', checkout: { storeId: 1, productId: 103, shippingCountry: 'PS', shippingCity: 'Demo' } }
        ] }));
        const child = spawn(process.execPath, [path.join(__dirname, 'benchmark.cjs'), file], {
            env: { ...process.env, MARKETHUB_RESTORED_COPY_APPROVED: 'yes', MARKETHUB_BENCH_TOKEN: token },
            stdio: 'inherit', windowsHide: true
        });
        const [code] = await once(child, 'exit');
        assert.equal(code, 0);
        const [[{ stock_qty: after }]] = await db.query('SELECT stock_qty FROM products WHERE id=103');
        assert.equal(after, 0);
        console.log('PASS read/checkout benchmark and ten committed units');
    } finally {
        if (file) await unlink(file);
        if (dir) await rmdir(dir);
        if (listener) await new Promise(resolve => listener.close(resolve));
        if (close) await close();
        await db.end();
    }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
