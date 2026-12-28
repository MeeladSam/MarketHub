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
        const errors = [];
        page.on('pageerror', error => errors.push(error.name));
        page.on('console', item => { if (item.type() === 'error') errors.push('console'); });
        page.on('response', response => {
            if (response.status() >= 400) errors.push('HTTP ' + response.status());
        });
        page.on('requestfailed', request => {
            if (!request.failure()?.errorText.includes('ABORTED')) errors.push('network');
        });
        const button = name => page.getByRole('button', { name, exact: true });
        async function mobile(section) {
            const width = await page.evaluate(() => document.documentElement.scrollWidth);
            if (width > 390) {
                console.log(await page.evaluate(() => [...document.querySelectorAll('main *')]
                    .filter(el => el.getBoundingClientRect().right > 390 && !el.closest('table'))
                    .slice(0, 8).map(el => [el.tagName, el.className, el.offsetWidth])));
            }
            assert.ok(width <= 390, section + ' overflow: ' + width);
        }
        const buyerEmail = randomUUID() + '@example.invalid';
        const sellerEmail = randomUUID() + '@example.invalid';
        const pass = 'Browser-' + randomUUID() + '-Demo1!';
        async function login(tab, email) {
            await tab.locator('#loginEmail').fill(email);
            await tab.locator('#loginPassword').fill(pass);
            const response = tab.waitForResponse(r => r.url() === api + '/api/auth/login' && r.request().method() === 'POST');
            await tab.getByRole('button', { name: 'Login', exact: true }).last().click();
            const result = await response;
            assert.equal(result.status(), 200);
            return result.json();
        }
        await page.goto(web + '/register');
        await page.locator('[name=fullName]').fill('Browser fixture customer');
        await page.locator('#registerEmail').fill(buyerEmail);
        await page.locator('#registerPassword').fill(pass);
        await page.locator('#confirmPassword').fill(pass);
        await page.getByRole('button', { name: 'Create Account' }).click();
        await page.getByRole('button', { name: 'Go to Login' }).click();
        const buyer = await login(page, buyerEmail);
        await sql.execute('INSERT IGNORE INTO mh_store_access (store_id) VALUES (1)');
        const buyerLinks = async () => (await sql.execute(`SELECT c.id FROM mh_customer_links l
            JOIN customers c ON c.id=l.customer_id AND c.store_id=l.store_id
            JOIN stores s ON s.id=c.store_id AND s.tenant_id=c.tenant_id
            WHERE l.account_id=? AND l.store_id=1 AND c.email=?`, [buyer.user.id, buyerEmail]))[0];
        assert.equal((await buyerLinks()).length, 0);
        const [seller] = await sql.execute("INSERT INTO mh_accounts (email,full_name,password_hash,role) VALUES (?, 'Browser merchant', ?, 'merchant')",
            [sellerEmail, await hashPassword(pass)]);
        await sql.execute("INSERT INTO mh_store_grants VALUES (?,1,'orders:read'),(?,1,'orders:fulfill')", [seller.insertId, seller.insertId]);
        await button('My Profile').click();
        await page.locator('#profileName').waitFor();
        await mobile('profile');
        await stop(apiProcess);
        apiProcess = runApi();
        await waitFor(api + '/api/ready', apiProcess);
        const identity = await fetch(api + '/api/accounts/me', { headers: { Authorization: 'Bearer ' + buyer.token } });
        assert.equal(identity.status, 200);
        await page.getByRole('button', { name: 'Shopping Cart', exact: true }).click();
        await page.getByLabel('Store ID').fill('1');
        await page.getByRole('button', { name: 'Select Store' }).click();
        assert.match(page.url(), /\/cart\?storeId=1$/);
        const keys = new Set();
        async function addAndCheckout(product, mock) {
            const added = page.waitForResponse(r => r.url() === api + '/api/cart/1/items' && r.request().method() === 'POST');
            await page.locator('#productId').fill(String(product));
            await page.getByRole('button', { name: 'Add to Cart', exact: false }).click();
            const response = await added;
            assert.equal(response.status(), 200);
            const key = response.request().headers()['idempotency-key'];
            assert.ok(key && !keys.has(key));
            keys.add(key);
            assert.equal((await buyerLinks()).length, 1);
            await page.getByText('Total Items: 1', { exact: true }).waitFor();
            await page.getByRole('button', { name: 'Checkout', exact: true }).click();
            await page.getByLabel('City', { exact: true }).fill('Nablus');
            await page.getByLabel('Country or territory').selectOption('PS');
            await page.getByRole('radio', { name: mock ? 'Mock Online Payment' : 'Cash on Delivery' }).check();
            if (mock) await page.getByRole('button', { name: 'Use approved demo card' }).click();
            await page.getByRole('button', { name: 'Place order' }).click();
            await page.getByRole('heading', { name: 'Order received' }).waitFor();
            return Number(new URL(page.url()).searchParams.get('orderId'));
        }
        const online = await addAndCheckout(101, true);
        await page.getByRole('button', { name: 'Back to cart' }).click();
        const cod = await addAndCheckout(102, false);
        const [owned] = await sql.execute(`SELECT customer_id, order_number FROM orders
            WHERE id IN (?,?) AND tenant_id=1 AND store_id=1 ORDER BY id`, [online, cod]);
        const [link] = await buyerLinks();
        assert.deepEqual(owned.map(o => o.customer_id), [link.id, link.id]);
        const confirmation = page.url();
        await page.reload();
        const loggedBack = await login(page, buyerEmail);
        await page.getByRole('heading', { name: 'Order received' }).waitFor();
        await page.getByRole('button', { name: 'View My Orders', exact: true }).click();
        assert.match(page.url(), /\/customer-orders\?storeId=1&orderId=/);
        await page.locator('dialog').getByText(owned[1].order_number, { exact: false }).first().waitFor();
        console.log('PASS registration with zero links, first add, one linked customer, two owned orders and history');
        await page.goto(confirmation);
        await login(page, sellerEmail);
        await page.getByRole('alert').filter({ hasText: 'unavailable for your account' }).waitFor();
        await page.getByRole('button', { name: 'Merchant Orders', exact: true }).click();
        await page.getByRole('heading', { name: /^Merchant orders$/i }).waitFor();
        const [[order]] = await sql.execute('SELECT order_number AS number FROM orders WHERE id = ?', [cod]);
        await page.getByRole('button', { name: 'View details for ' + order.number }).click();
        for (const status of ['confirmed', 'processing', 'shipped']) {
            const update = page.waitForResponse(r => r.url().endsWith('/' + cod + '/status'));
            await page.locator('dialog .mh-dialog-actions button').click();
            assert.equal((await (await update).json()).status, status);
        }
        await page.locator('dialog input[type=checkbox]').check();
        const delivered = page.waitForResponse(r => r.url().endsWith('/' + cod + '/status'));
        await page.locator('dialog .mh-dialog-actions button').click();
        assert.equal((await (await delivered).json()).status, 'delivered');
        await page.keyboard.press('Escape');
        await sql.execute("INSERT INTO mh_store_grants VALUES (?,1,'analytics:read')", [seller.insertId]);

        const analyticsResponse = page.waitForResponse(r =>
            r.url().includes('/api/stores/1/analytics/dashboard') &&
            r.request().method() === 'GET'
        );

        await page.getByRole('button', { name: 'Sales Analytics', exact: true }).click();

        const analytics = await analyticsResponse;
        assert.equal(analytics.status(), 200);

        const dashboard = await analytics.json();
        assert.equal(dashboard.success, true);
        assert.ok(dashboard.data.overview);
        assert.ok(Array.isArray(dashboard.data.trend));

        await page.getByRole('heading', { name: 'Sales Analytics' }).waitFor();
        await mobile('analytics');
        await sql.execute("INSERT INTO mh_store_grants VALUES (?,1,'products:read'),(?,1,'products:write')",
            [seller.insertId, seller.insertId]);
        await button('Products').click();
        await button('Add Product').click();
        const sku = randomUUID();
        for (const [name, value] of Object.entries({ sku, title: 'Browser item', category: 'Fixture', price: '4.50', stockQty: '5' })) {
            await page.locator('input[name=' + name + ']').fill(value);
        }
        await button('Save Product').click();
        const itemRow = page.getByRole('row').filter({ hasText: sku });
        await itemRow.waitFor();
        await mobile('products');
        await itemRow.getByText('Edit', { exact: true }).click();
        await page.locator('input[name=title]').fill('Browser edited item');
        await button('Update Product').click();
        await itemRow.getByText('Browser edited item').waitFor();
        await button('Inventory').click();
        await itemRow.getByText('Adjust Stock').click();
        await page.getByPlaceholder('Example: 10 or -5').fill('-2');
        await page.getByPlaceholder('Example: New shipment').fill('Browser adjustment');
        await button('Save Adjustment').click();
        await page.getByText('Stock updated successfully!').waitFor();
        await mobile('inventory');
        await button('Products').click();
        page.once('dialog', dialog => dialog.accept());
        await itemRow.getByText('Archive', { exact: true }).click();
        await page.getByText('Product archived successfully!').waitFor();
        const [[product]] = await sql.execute('SELECT stock_qty, is_active FROM products WHERE store_id=1 AND sku=?', [sku]);
        assert.deepEqual(product, { stock_qty: 3, is_active: 0 });
        await button('Logout').click();
        const adminEmail = randomUUID() + '@example.invalid';
        await sql.execute("INSERT INTO mh_accounts(email,full_name,password_hash,role) VALUES (?,'Admin fixture',?,'admin')",
            [adminEmail, await hashPassword(pass)]);
        await login(page, adminEmail);
        await page.locator('#accountId').fill(String(seller.insertId));
        await button('Find Account').click();
        await button('Deactivate Account').waitFor();
        await mobile('accounts');
        await button('Monitoring').click();
        await page.getByText('System Monitoring').waitFor();
        await page.getByText('Connected', { exact: true }).first().waitFor();
        await mobile('monitoring');
        assert.deepEqual(errors, []);
        console.log('PASS profile accounts products edit stock archive analytics monitoring mobile console and network');
        await page.getByRole('button', { name: 'Logout', exact: true }).click();
        await page.getByRole('heading', { name: 'Login' }).waitFor();
        const [payments] = await sql.execute('SELECT provider, status FROM payments WHERE checkout_order_id IN (?,?) ORDER BY checkout_order_id',
            [online, cod]);
        assert.deepEqual(payments, [{ provider: 'card', status: 'captured' }, { provider: 'cod', status: 'captured' }]);
        const sessionStillValid = await fetch(api + '/api/accounts/me', { headers: { Authorization: 'Bearer ' + loggedBack.token } });
        assert.equal(sessionStillValid.status, 200);
        console.log(JSON.stringify({ viewport: '390x844', registration: true, sessionAfterRestart: true, persistentBuyer: true,
            cartAndStore: true, mock: true, cod: true, confirmationAfterRefresh: true, history: true,
            incorrectRoleDenied: true, merchantFulfillment: true, logoutUI: true }));
    } finally {
        if (browser) await browser.close();
        await stop(vite);
        await stop(apiProcess);
        await sql.end();
    }
}

main().catch(error => { console.error(error.name, error.message); process.exitCode = 1; });

