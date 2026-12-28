const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const path = require('node:path');
const { openLab, assertLabRedis } = require('../environment/lab-guard');
const { hashPassword } = require('../../../src/utils/password');
const { chromium } = require(process.env.MARKETHUB_BROWSER_PACKAGE || 'playwright-core');

async function freePort() {
    const listener = createServer().listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const { port } = listener.address();
    await new Promise(resolve => listener.close(resolve));
    return port;
}

async function stop(child) {
    if (child && child.exitCode === null && child.signalCode === null) {
        const ended = once(child, 'exit');
        child.kill();
        await ended;
    }
}

async function waitFor(url, child) {
    for (let i = 0; i < 90; i++) {
        if (child.exitCode !== null) throw new Error('Test server exited before becoming ready');
        if (await fetch(url).then(response => response.ok, () => false)) return;
        await sleep(125);
    }
    throw new Error('Loopback server not ready');
}

async function main() {
    await assertLabRedis();
    const sql = await openLab();
    let apiProcess, vite, browser;
    try {
        const [apiPort, frontPort] = [await freePort(), await freePort()];
        const api = 'http://127.0.0.1:' + apiPort;
        const web = 'http://127.0.0.1:' + frontPort;
        const repo = path.resolve(__dirname, '../../../..');
        const frontend = path.join(repo, 'frontend');
        const backend = path.join(repo, 'backend');
        const env = { ...process.env, PORT: String(apiPort), BIND_HOST: '127.0.0.1', FRONTEND_ORIGIN: web,
            MARKETHUB_IDENTITY_SCHEMA: 'proposed-v1', MARKETHUB_CUSTOMER_PROVISIONING_STORES: '1:1', REDIS_URL: process.env.MARKETHUB_TEST_REDIS_URL,
            CHECKOUT_IDEMPOTENCY_ENABLED: 'true', MARKETHUB_REDIS_PREFIX: 'markethub:browser:' + randomUUID() };
        const runApi = () => spawn(process.execPath, ['src/server.js'], { cwd: backend, env, stdio: 'ignore', windowsHide: true });
        apiProcess = runApi();
        await waitFor(api + '/api/ready', apiProcess);
        vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(frontPort), '--strictPort'],
            { cwd: frontend, env: { ...process.env, VITE_API_URL: api, VITE_ENABLE_ACCOUNT_MANAGEMENT: 'true' }, stdio: 'ignore', windowsHide: true });
        await waitFor(web, vite);
        browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_EXECUTABLE || undefined,
            args: ['--no-first-run', '--disable-background-networking', '--disable-gpu'] });
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        page.setDefaultTimeout(12000);

        const email = randomUUID() + '@example.invalid';
        const pass = 'Browser-' + randomUUID() + '-Demo1!';

        const [seller] = await sql.execute(
            "INSERT INTO mh_accounts (email,full_name,password_hash,role) VALUES (?, 'F04 Browser Merchant', ?, 'merchant')",
            [email, await hashPassword(pass)]
        );

        await sql.execute(
            'INSERT IGNORE INTO mh_store_access (store_id) VALUES (1)'
        );

        await sql.execute(
            "INSERT INTO mh_store_grants VALUES (?,1,'products:read'),(?,1,'products:write')",
            [seller.insertId, seller.insertId]
        );

        const button = name =>
            page.getByRole('button', { name, exact: true });

        async function login() {
            await page.locator('#loginEmail').fill(email);
            await page.locator('#loginPassword').fill(pass);

            const response = page.waitForResponse(r =>
                r.url() === api + '/api/auth/login' &&
                r.request().method() === 'POST'
            );

            await button('Login').last().click();
            assert.equal((await response).status(), 200);
        }

        await page.goto(web + '/login');
        await login();

        page.on('pageerror', error => {
            console.log('PAGE ERROR:', error.message);
        });

        page.on('response', response => {
            if (response.status() >= 400) {
                console.log(
                    'HTTP ERROR:',
                    response.status(),
                    new URL(response.url()).pathname
                );
            }
        });

        async function selectStoreIfNeeded() {
            const select = button('Select Store');

            if (await select.isVisible()) {
                await page.getByLabel('Store ID').fill('1');
                await select.click();
                console.log('Selected store 1');
            }
        }

        await button('Products').click();
        await selectStoreIfNeeded();

        try {
            await button('Add Product').click();
        } catch (error) {
            console.log('===== PAGE DIAGNOSTICS =====');
            console.log('URL:', page.url());
            console.log(await page.locator('body').innerText());

            console.log('BUTTONS:', await page
                .getByRole('button').allTextContents());

            console.log('MERCHANT GRANTS:', (await sql.execute(
                'SELECT * FROM mh_store_grants WHERE account_id=?',
                [seller.insertId]
            ))[0]);

            await page.screenshot({
                path: process.env.MARKETHUB_BROWSER_EVIDENCE +
                    '/f04-browser-failure.png',
                fullPage: true
            });

            throw error;
        }

        const sku = randomUUID();

        for (const [name, value] of Object.entries({
            sku,
            title: 'F04 Browser Fixture',
            category: 'Fixture',
            price: '4.50',
            stockQty: '10'
        })) {
            await page.locator('input[name=' + name + ']').fill(value);
        }

        await button('Save Product').click();

        const row = page.getByRole('row').filter({ hasText: sku });

        await row.waitFor();

        const [[product]] = await sql.execute(
            'SELECT id FROM products WHERE store_id=1 AND sku=?',
            [sku]
        );

        const endpoint =
            api + '/api/stores/1/products/' + product.id + '/stock';

        async function state() {
            const [[p]] = await sql.execute(
                'SELECT stock_qty FROM products WHERE id=?',
                [product.id]
            );

            const [[m]] = await sql.execute(
                'SELECT COUNT(*) AS total FROM inventory_movements WHERE product_id=?',
                [product.id]
            );

            const [[r]] = await sql.execute(
                'SELECT COUNT(*) AS total FROM inventory_adjustment_requests WHERE account_id=?',
                [seller.insertId]
            );

            return {
                stock: Number(p.stock_qty),
                movements: Number(m.total),
                receipts: Number(r.total)
            };
        }

        const before = await state();
        assert.equal(before.stock, 10);

        await button('Inventory').click();
        await selectStoreIfNeeded();
        await row.getByText('Adjust Stock').click();

        const quantity = page.getByPlaceholder('Example: 10 or -5');
        const reason = page.getByPlaceholder('Example: New shipment');

        await quantity.fill('2');
        await reason.fill('F04 lost response regression');

        let requests = 0;
        let originalKey;
        let committed = false;

        const loseResponse = async route => {
            if (route.request().method() !== 'POST') {
                return route.continue();
            }

            requests++;
            originalKey = route.request().headers()['idempotency-key'];
            assert.ok(originalKey);

            const response = await route.fetch();
            assert.equal(response.status(), 200);

            committed = true;

            await route.abort('failed');
        };

        await page.route(endpoint, loseResponse);

        await button('Save Adjustment').evaluate(el => {
            el.click();
            el.click();
        });

        try {
            await button('Retry Adjustment').waitFor({
                state: 'visible'
            });

            for (let i = 0; i < 100; i++) {
                if (committed &&
                    await button('Retry Adjustment').isEnabled()) {
                    break;
                }

                await sleep(100);
            }

            assert.equal(
                await button('Retry Adjustment').isEnabled(),
                true
            );

            assert.equal(committed, true);

            const pending = await page.evaluate(() =>
                Object.keys(sessionStorage)
                    .filter(key =>
                        key.includes('markethub:inventory-adjustment:v1')
                    )
                    .map(key => JSON.parse(sessionStorage.getItem(key)))
            );

            assert.equal(pending.length, 1);
            assert.equal(pending[0].key, originalKey);

            console.log('PASS: Pending request retained in sessionStorage');

        } catch (error) {
            console.log('===== LOST RESPONSE DIAGNOSTICS =====');
            console.log('Requests:', requests);
            console.log('Committed:', committed);
            console.log('Before:', before);
            console.log('Current:', await state());
            console.log(await page.locator('body').innerText());

            await page.screenshot({
                path: process.env.MARKETHUB_BROWSER_EVIDENCE +
                    '/f04-lost-response-failure.png',
                fullPage: true
            });

            throw error;
        }

        assert.equal(committed, true);
        assert.equal(requests, 1);

        assert.deepEqual(await state(), {
            stock: before.stock + 2,
            movements: before.movements + 1,
            receipts: before.receipts + 1
        });

        console.log('PASS: Double submission sends one POST');
        console.log('PASS: Lost response occurs after committed adjustment');

        await page.unroute(endpoint, loseResponse);

        await page.reload();

        await page.locator('#loginEmail').waitFor();
        await login();

        await button('Inventory').waitFor();

        await button('Retry Adjustment').waitFor({
            state: 'visible',
            timeout: 15000
        });

        assert.equal(
            await page.locator('dialog[open]').count(),
            1
        );

        console.log('PASS: Pending adjustment dialog restored automatically');

        assert.equal(await quantity.inputValue(), '2');
        assert.equal(
            await reason.inputValue(),
            'F04 lost response regression'
        );

        console.log('PASS: Pending adjustment survives page refresh');

        const replayResponse = page.waitForResponse(r =>
            r.url() === endpoint &&
            r.request().method() === 'POST'
        );

        await button('Retry Adjustment').click();

        const replay = await replayResponse;

        assert.equal(replay.status(), 200);

        assert.equal(
            replay.request().headers()['idempotency-key'],
            originalKey
        );

        await page.getByText('Stock updated successfully!').waitFor();

        const afterReplay = await state();

        assert.deepEqual(afterReplay, {
            stock: before.stock + 2,
            movements: before.movements + 1,
            receipts: before.receipts + 1
        });

        console.log('PASS: Refresh retry uses original key without duplicate mutation');

        await row.getByText('Adjust Stock').click();

        await quantity.fill('-1000000');
        await reason.fill('F04 rejection regression');

        const rejectedResponse = page.waitForResponse(r =>
            r.url() === endpoint &&
            r.request().method() === 'POST'
        );

        await button('Save Adjustment').click();

        const rejected = await rejectedResponse;

        assert.equal(rejected.status(), 409);

        const rejection = await rejected.json();

        assert.equal(rejection.code, 'ADJUSTMENT_REJECTED');

        const rejectedKey =
            rejected.request().headers()['idempotency-key'];

        await button('Save Adjustment').waitFor();

        assert.deepEqual(await state(), afterReplay);

        await quantity.fill('1');

        const correctedResponse = page.waitForResponse(r =>
            r.url() === endpoint &&
            r.request().method() === 'POST'
        );

        await button('Save Adjustment').click();

        const corrected = await correctedResponse;

        assert.equal(corrected.status(), 200);

        assert.notEqual(
            corrected.request().headers()['idempotency-key'],
            rejectedKey
        );

        await page.getByText('Stock updated successfully!').waitFor();

        assert.deepEqual(await state(), {
            stock: before.stock + 3,
            movements: before.movements + 2,
            receipts: before.receipts + 2
        });

        console.log('PASS: Definitive rejection permits corrected request with new key');

        console.log('ALL 5 F04 BROWSER CHECKS PASSED');

    } finally {
        if (browser) await browser.close();
        await stop(vite);
        await stop(apiProcess);
        await sql.end();
    }
}

main().catch(error => { console.error(error.name, error.message); process.exitCode = 1; });
