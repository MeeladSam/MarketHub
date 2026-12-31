const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { openCatalogLab } = require('./catalog-fixture');
const { hashPassword } = require('../../../src/utils/password');

// Use a new, indexed synthetic fixture. Never change the tenant of an existing product.
test('composed catalog, search, cart and merchant boundaries', async t => {
    const { db } = await openCatalogLab();
    t.after(() => db.end());
    const [[fixture]] = await db.query("SELECT COUNT(*) n FROM products WHERE sku IN ('LARGE','ARCHIVED','BLUE','CLOSED') AND id IN (401,402,404,9007199254740993)");
    assert.equal(fixture.n, 4, 'Load the dedicated catalog fixture before this test');
    Object.assign(process.env, {
        CHECKOUT_IDEMPOTENCY_ENABLED: 'true', MARKETHUB_IDENTITY_SCHEMA: 'proposed-v1',
        MARKETHUB_CUSTOMER_PROVISIONING_STORES: '1:1', MARKETHUB_REDIS_PREFIX: 'markethub:catalog:' + randomUUID(),
        REDIS_URL: process.env.MARKETHUB_TEST_REDIS_URL
    });
    const { app, close } = await require('../../../src/composition').composeApplication();
    const server = app.listen(0, '127.0.0.1');
    t.after(async () => {
        await new Promise(resolve => server.close(resolve));
        await close();
        await require('../../../src/config/elasticsearch').close();
    });
    await once(server, 'listening');
    async function call(path, expected = 200, token, body, key) {
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
            method: body ? 'POST' : 'GET', body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }),
                ...(key && { 'Idempotency-Key': key }) }
        });
        assert.equal(response.status, expected, path + ' returned ' + response.status);
        return response.json();
    }
    const password = 'Lab!' + randomUUID() + 'Z9';
    const hash = await hashPassword(password);
    async function signIn(role) {
        const email = randomUUID() + '@example.invalid';
        const [row] = await db.execute('INSERT INTO mh_accounts(email,full_name,password_hash,role) VALUES(?,?,?,?)',
            [email, 'Synthetic user', hash, role]);
        const { token } = await call('auth/login', 200, null, { email, password });
        return { token, id: row.insertId };
    }
    const buyer = await signIn('customer');
    const products = 'stores/1/products';
    const catalog = 'catalog/' + products;
    const search = catalog + '/search';
    const large = '9007199254740993';

    await t.test('public pages and protected management have independent contracts', async () => {
        const first = (await call(catalog + '?limit=3')).data;
        const next = (await call(catalog + '?limit=3&page=2')).data;
        assert.equal(new Set([...first.items, ...next.items].map(p => p.id)).size, 6);
        assert.ok(first.items.every(p => p.storeId === '1' && !('tenantId' in p)));
        await call(products, 401);
        await call(products, 403, buyer.token);
        const seller = await signIn('merchant');
        await db.execute("INSERT INTO mh_store_grants VALUES (?,1,'products:read')", [seller.id]);
        assert.ok(Array.isArray((await call(products, 200, seller.token)).data));
        await call('stores/2/products', 403, seller.token);
        await call(products, 403, seller.token, { title: 'Denied' });
    });

    await t.test('inactive store, archived product, foreign labels and malformed IDs', async () => {
        assert.equal((await call('catalog/stats')).data.storeCount, 2);
        assert.deepEqual((await call('catalog/stores')).data.items.map(s => s.id).sort(), ['1', '2']);
        for (const path of ['stores/closed', 'stores/3/products', 'stores/3/products/search',
            'products/401', 'products/402', 'products/402/related']) await call('catalog/' + path, 404);
        for (const path of ['products/0', 'products/01', 'products/18446744073709551616',
            'stores/4294967296/products', 'stores/01/products/search', 'stores/1/cart-products?ids=1,x']) {
            await call('catalog/' + path, 400);
        }
        const rows = (await call('catalog/stores/1/cart-products?ids=101,201,402')).data;
        assert.deepEqual(rows.map(p => p.id), ['101']);
        const related = (await call('catalog/products/101/related')).data.items;
        assert.ok(related.length && related.every(p => p.storeId === '1' && p.id !== '101'));
    });

    await t.test('real Elasticsearch applies store, tenant, active, stock and filter constraints', async () => {
        const result = (await call(search + '?limit=50')).data;
        assert.equal(result.total, (await call(catalog + '?limit=50')).data.total);
        assert.ok(result.hits.every(p => p.storeId === '1' && !['402', '201'].includes(p.id)));
        const filtered = (await call(search + '?q=Notebook&category=Books&minPrice=10&maxPrice=12&available=true')).data;
        assert.deepEqual(filtered.hits.map(p => p.id), ['404']);
        assert.ok(!(await call(search + '?available=true&limit=50')).data.hits.some(p => p.id === '403'));
        assert.equal((await call(search + '?page=500&limit=20')).data.hits.length, 0);
        const error = await call(search + '?page=501&limit=20', 400);
        assert.equal(error.message, 'Page exceeds the search limit. Narrow your search.');
    });

    await t.test('exact high IDs can be browsed but cannot provision or enter commerce', async () => {
        assert.equal((await call('catalog/products/' + large)).data.id, large);
        assert.equal((await call(search + '?q=Exact')).data.hits[0].id, large);
        await call('cart/1/items', 400, buyer.token, { productId: large, quantity: 1 });
        const [links] = await db.execute('SELECT * FROM mh_customer_links WHERE account_id=?', [buyer.id]);
        assert.equal(links.length, 0);
    });

    await t.test('first authenticated add provisions once and a repeated key leaves one unit', async () => {
        const item = { productId: '101', quantity: 1 };
        const key = randomUUID();
        await call('cart/1/items', 401, null, item);
        await call('cart/1/items', 200, buyer.token, item, key);
        await call('cart/1/items', 200, buyer.token, item, key);
        assert.equal((await call('cart/1', 200, buyer.token)).totalItems, 1);
        const other = await signIn('customer');
        assert.equal((await call('cart/1', 200, other.token)).totalItems, 0);
        await call('cart/2', 403, buyer.token);
        const [links] = await db.execute('SELECT store_id FROM mh_customer_links WHERE account_id=?', [buyer.id]);
        assert.deepEqual(links.map(row => row.store_id), [1]);
    });
});
