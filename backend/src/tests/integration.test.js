'use strict';

require('dotenv').config();

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/repositories/db');

const BASE = (process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/+$/, '');

async function get(path) {
  const res = await fetch(`${BASE}${path}`);
  const body = await res.json().catch(() => null);
  return { status: res.status, body, headers: res.headers };
}
const sql = (text, params = []) => db.query(text, params, 'test');

const ctx = { A: null, B: null, sampleProduct: null };

before(async () => {
  const health = await fetch(`${BASE}/api/health`).catch(() => null);
  if (!health) throw new Error(`API not reachable at ${BASE}. Start the server first (npm run dev).`);

  // First stores by id that actually have active products (cheap LIMIT 1 probes).
  const candidates = await sql(
    'SELECT CAST(id AS CHAR) AS id, tenant_id AS tenantId, slug FROM stores ORDER BY id LIMIT 12'
  );
  const populated = [];
  for (const store of candidates) {
    const probe = await sql(
      'SELECT 1 AS ok FROM products WHERE store_id = ? AND tenant_id = ? AND is_active = 1 LIMIT 1',
      [store.id, store.tenantId]
    );
    if (probe.length) populated.push(store);
    if (populated.length === 2) break;
  }
  [ctx.A, ctx.B] = populated;

  if (ctx.A) {
    const page = await get(`/api/stores/${ctx.A.id}/products?limit=1`);
    ctx.sampleProduct = page.body?.data?.items?.[0] ?? null;
  }
});

after(async () => {
  await db.close();
});

test('health check still works', async () => {
  const res = await get('/api/health');
  assert.equal(res.status, 200);
});

test('every response carries an X-Request-Id header', async () => {
  const res = await get('/api/stores?limit=1');
  assert.match(res.headers.get('x-request-id') ?? '', /^[A-Za-z0-9_-]{8,64}$/);
});

test('GET /api/stores: envelope, pagination fields, no tenant data', async () => {
  const { status, body } = await get('/api/stores?page=1&limit=2');
  assert.equal(status, 200);
  assert.equal(body.success, true);
  assert.equal(typeof body.message, 'string');
  const { items, page, limit, total, totalPages } = body.data;
  assert.equal(page, 1);
  assert.equal(limit, 2);
  assert.ok(items.length <= 2);
  assert.equal(totalPages, total === 0 ? 0 : Math.ceil(total / limit));
  for (const item of items) {
    assert.equal(typeof item.id, 'string');
    assert.equal('tenantId' in item || 'tenant_id' in item, false);
    assert.equal(typeof item.productCount, 'number');
    assert.ok('logo' in item && 'banner' in item && Array.isArray(item.highlights));
  }
});

test('GET /api/stores?q= matches by slug and treats % as a literal', async (t) => {
  if (!ctx.A) return t.skip('no store with active products');
  const bySlug = await get(`/api/stores?q=${encodeURIComponent(ctx.A.slug)}`);
  assert.equal(bySlug.status, 200);
  assert.ok(bySlug.body.data.items.some((s) => s.slug === ctx.A.slug));

  const wildcard = await get('/api/stores?q=%25');
  assert.equal(wildcard.status, 200);
  for (const s of wildcard.body.data.items) {
    assert.ok(`${s.name} ${s.slug}`.includes('%'), 'a bare % must not behave as a wildcard');
  }
});

test('validation errors return 400 in the standard error shape', async () => {
  const bad = [
    '/api/stores?page=0',
    '/api/stores?page=abc',
    '/api/stores?limit=51',
    '/api/stores?limit=-1',
    '/api/stores?page=1&page=2',
    `/api/stores?q=${'a'.repeat(101)}`,
    '/api/stores/abc/products',
    '/api/stores/0/products',
    '/api/stores/4294967296/products',
    '/api/products/0',
    '/api/products/-5',
    '/api/products/1abc',
    '/api/products/18446744073709551616',
    '/api/stores/bad%20slug!',
    '/api/stores/some-slug?include=secrets',
  ];
  for (const path of bad) {
    const { status, body } = await get(path);
    assert.equal(status, 400, path);
    assert.equal(body.success, false, path);
    assert.equal(typeof body.message, 'string', path);
    assert.equal('data' in body, false, path);
  }
});

test('result window: page * limit beyond 10,000 is rejected, the boundary is allowed', async (t) => {
  if (!ctx.A) return t.skip('no store with active products');
  assert.equal((await get(`/api/stores/${ctx.A.id}/products?page=201&limit=50`)).status, 400);
  assert.equal((await get(`/api/stores/${ctx.A.id}/products?page=200&limit=50`)).status, 200);
  assert.equal((await get('/api/stores?page=9999')).status, 400);
});

test('unknown routes and resources return 404', async () => {
  const route = await get('/api/nope');
  assert.equal(route.status, 404);
  assert.deepEqual(route.body, { success: false, message: 'Route not found' });

  const store = await get('/api/stores/does-not-exist-xyz');
  assert.equal(store.status, 404);
  assert.equal(store.body.message, 'Store not found');

  assert.equal((await get('/api/stores/4294967295/products')).status, 404);
  assert.equal((await get('/api/products/18446744073709551615')).status, 404);
});

test('GET /api/stores/:slug returns details; categories only when requested', async (t) => {
  if (!ctx.A) return t.skip('no store with active products');
  const plain = await get(`/api/stores/${ctx.A.slug}`);
  assert.equal(plain.status, 200);
  assert.equal(plain.body.data.id, ctx.A.id);
  assert.equal('categories' in plain.body.data, false);
  assert.equal('tenantId' in plain.body.data, false);

  const withCategories = await get(`/api/stores/${ctx.A.slug}?include=categories`);
  assert.equal(withCategories.status, 200);
  assert.ok(Array.isArray(withCategories.body.data.categories));
});

test('store products: only this store, only active, totals match SQL, pages do not overlap', async (t) => {
  if (!ctx.A) return t.skip('no store with active products');
  const { A } = ctx;

  const first = await get(`/api/stores/${A.id}/products?page=1&limit=5`);
  assert.equal(first.status, 200);
  const { items, total, totalPages } = first.body.data;
  assert.ok(items.length > 0 && items.length <= 5);
  assert.ok(items.every((p) => p.storeId === A.id));

  // One COUNT(*) on one store. On a very large store this can take seconds (set TEST-store accordingly).
  const [{ n }] = await sql(
    'SELECT COUNT(*) AS n FROM products WHERE store_id = ? AND tenant_id = ? AND is_active = 1',
    [A.id, A.tenantId]
  );
  assert.equal(total, Number(n));
  assert.equal(totalPages, Math.ceil(total / 5));

  // Every returned id belongs to this store AND this store's tenant, and is active.
  const rows = await sql(
    'SELECT CAST(id AS CHAR) AS id, store_id AS storeId, tenant_id AS tenantId, is_active AS isActive FROM products WHERE id IN (?)',
    [items.map((p) => p.id)]
  );
  assert.equal(rows.length, items.length);
  for (const row of rows) {
    assert.equal(String(row.storeId), A.id);
    assert.equal(String(row.tenantId), String(A.tenantId));
    assert.equal(Number(row.isActive), 1);
  }

  if (totalPages >= 2) {
    const second = await get(`/api/stores/${A.id}/products?page=2&limit=5`);
    const firstIds = new Set(items.map((p) => p.id));
    assert.ok(second.body.data.items.every((p) => !firstIds.has(p.id)), 'pages must not overlap');
  }
});

test('inactive products are never listed, returned, or used as related', async (t) => {
  if (!ctx.A) return t.skip('no store with active products');
  const [inactive] = await sql(
    'SELECT CAST(id AS CHAR) AS id FROM products WHERE store_id = ? AND tenant_id = ? AND is_active = 0 LIMIT 1',
    [ctx.A.id, ctx.A.tenantId]
  );
  if (!inactive) return t.skip('store A has no inactive product to test with');

  assert.equal((await get(`/api/products/${inactive.id}`)).status, 404);
  assert.equal((await get(`/api/products/${inactive.id}/related`)).status, 404);
  const list = await get(`/api/stores/${ctx.A.id}/products?limit=50`);
  assert.ok(list.body.data.items.every((p) => p.id !== inactive.id));
});

test('product details: exact ids, price as number, embedded store matches', async (t) => {
  if (!ctx.sampleProduct) return t.skip('no sample product');
  const { status, body } = await get(`/api/products/${ctx.sampleProduct.id}`);
  assert.equal(status, 200);
  const p = body.data;
  assert.equal(p.id, ctx.sampleProduct.id);
  assert.equal(typeof p.id, 'string');
  assert.equal(typeof p.price, 'number');
  assert.equal(p.storeId, ctx.A.id);
  assert.equal(p.store.id, p.storeId);
  assert.equal(p.store.slug, ctx.A.slug);
  assert.equal(typeof p.inStock, 'boolean');
  assert.equal('tenantId' in p, false);
});

test('related products: max 4, same store, never itself, all active, same category first', async (t) => {
  if (!ctx.sampleProduct) return t.skip('no sample product');
  const { body } = await get(`/api/products/${ctx.sampleProduct.id}/related`);
  const items = body.data.items;
  assert.ok(items.length <= 4);
  assert.ok(items.every((p) => p.storeId === ctx.A.id));
  assert.ok(items.every((p) => p.id !== ctx.sampleProduct.id));

  if (items.length) {
    const rows = await sql(
      'SELECT COUNT(*) AS n FROM products WHERE id IN (?) AND store_id = ? AND tenant_id = ? AND is_active = 1',
      [items.map((p) => p.id), ctx.A.id, ctx.A.tenantId]
    );
    assert.equal(Number(rows[0].n), items.length);

    // Once a different category appears, no same-category item may follow it.
    const category = ctx.sampleProduct.category;
    let seenOther = false;
    for (const p of items) {
      if (p.category !== category) seenOther = true;
      else assert.equal(seenOther, false, 'same-category items must come first');
    }
  }
});

test('isolation: a store never exposes another store’s products', async (t) => {
  if (!ctx.A || !ctx.B) return t.skip('needs two stores with active products');

  const a = await get(`/api/stores/${ctx.A.id}/products?limit=50`);
  const b = await get(`/api/stores/${ctx.B.id}/products?limit=50`);
  const idsA = new Set(a.body.data.items.map((p) => p.id));
  assert.ok(b.body.data.items.every((p) => !idsA.has(p.id)), 'no product id appears in both stores');
  assert.ok(a.body.data.items.every((p) => p.storeId === ctx.A.id));
  assert.ok(b.body.data.items.every((p) => p.storeId === ctx.B.id));

  const bProduct = b.body.data.items[0];
  const detail = await get(`/api/products/${bProduct.id}`);
  assert.equal(detail.body.data.store.id, ctx.B.id);
  const related = await get(`/api/products/${bProduct.id}/related`);
  assert.ok(related.body.data.items.every((p) => p.storeId === ctx.B.id));

  if (String(ctx.A.tenantId) !== String(ctx.B.tenantId)) {
    const rows = await sql('SELECT tenant_id AS tenantId FROM products WHERE id IN (?)', [
      [...idsA],
    ]);
    assert.ok(rows.every((r) => String(r.tenantId) === String(ctx.A.tenantId)), 'no cross-tenant rows');
  }
});

test('BIGINT ids above 2^53 stay exact (runs only if such a product exists)', async (t) => {
  if (!ctx.A) return t.skip('no store with active products');
  const [big] = await sql(
    'SELECT CAST(id AS CHAR) AS id FROM products WHERE store_id = ? AND tenant_id = ? AND is_active = 1 AND id > 9007199254740991 LIMIT 1',
    [ctx.A.id, ctx.A.tenantId]
  );
  if (!big) return t.skip('no product id above 2^53 in store A');
  const { body } = await get(`/api/products/${big.id}`);
  assert.equal(body.data.id, big.id);
});

test('DESTRUCTIVE: a product whose tenant differs from its store is hidden (dev database only)', async (t) => {
  if (process.env.ALLOW_DESTRUCTIVE_TESTS !== '1') {
    return t.skip('set ALLOW_DESTRUCTIVE_TESTS=1 on a DEV database to run this test');
  }
  if (!ctx.A) return t.skip('no store with active products');

  const [other] = await sql('SELECT id FROM tenants WHERE id <> ? LIMIT 1', [ctx.A.tenantId]);
  const [victim] = await sql(
    'SELECT CAST(id AS CHAR) AS id FROM products WHERE store_id = ? AND tenant_id = ? AND is_active = 1 LIMIT 1',
    [ctx.A.id, ctx.A.tenantId]
  );
  if (!other || !victim) return t.skip('needs a second tenant and an active product');

  const before = (await get(`/api/stores/${ctx.A.id}/products?limit=1`)).body.data.total;

  try {
    await sql('UPDATE products SET tenant_id = ? WHERE id = CAST(? AS UNSIGNED)', [other.id, victim.id]);
  } catch (err) {
    return t.skip(`schema rejected the tenant change (${err.code}); isolation is also enforced by constraints`);
  }

  try {
    assert.equal((await get(`/api/products/${victim.id}`)).status, 404);
    const after = (await get(`/api/stores/${ctx.A.id}/products?limit=1`)).body.data.total;
    assert.equal(after, before - 1);
  } finally {
    await sql('UPDATE products SET tenant_id = ? WHERE id = CAST(? AS UNSIGNED)', [ctx.A.tenantId, victim.id]);
  }
});