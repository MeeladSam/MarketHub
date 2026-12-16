'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const AppError = require('../src/utils/AppError');
const {
  parseStoreId,
  parseProductId,
  parseSlug,
  parsePagination,
  parseSearchTerm,
  parseIncludes,
  escapeLike,
  buildPagination,
} = require('../src/utils/validators');
const { toStore, toProduct, toProductDetail } = require('../src/utils/serializers');
const { getTenantScope, isInScope } = require('../src/utils/tenantScope');
const { errorHandler } = require('../src/middleware/errorHandler');

const is400 = (e) => e instanceof AppError && e.statusCode === 400;

test('parseStoreId accepts INT UNSIGNED range and rejects everything else', () => {
  assert.equal(parseStoreId('1'), '1');
  assert.equal(parseStoreId('4294967295'), '4294967295');
  for (const bad of ['0', '4294967296', '01', '1.5', '-1', 'abc', '', ' 1', undefined, 5]) {
    assert.throws(() => parseStoreId(bad), is400, `should reject ${String(bad)}`);
  }
});

test('parseProductId keeps BIGINT digits exact and enforces the range', () => {
  assert.equal(parseProductId('9007199254740993'), '9007199254740993');
  assert.equal(parseProductId('18446744073709551615'), '18446744073709551615');
  assert.throws(() => parseProductId('18446744073709551616'), is400);
  assert.throws(() => parseProductId('0'), is400);
  assert.throws(() => parseProductId('1abc'), is400);
});

test('parseSlug', () => {
  assert.equal(parseSlug('urban-thread_2'), 'urban-thread_2');
  for (const bad of ['', 'bad slug', 'a/b', 'x!', 'a'.repeat(256), undefined]) {
    assert.throws(() => parseSlug(bad), is400);
  }
});

test('parsePagination defaults, bounds and result window', () => {
  assert.deepEqual(parsePagination({}), { page: 1, limit: 12, offset: 0 });
  assert.deepEqual(parsePagination({ page: '3', limit: '10' }), { page: 3, limit: 10, offset: 20 });
  assert.deepEqual(parsePagination({ page: '200', limit: '50' }), { page: 200, limit: 50, offset: 9950 });
  for (const bad of [
    { page: '0' },
    { page: 'abc' },
    { page: ['1', '2'] },
    { limit: '51' },
    { limit: '-1' },
    { page: '201', limit: '50' }, // offset 10000 + 50 > window
    { page: '99999' },
  ]) {
    assert.throws(() => parsePagination(bad), is400, JSON.stringify(bad));
  }
});

test('parseSearchTerm, escapeLike and parseIncludes', () => {
  assert.equal(parseSearchTerm(undefined), '');
  assert.equal(parseSearchTerm('  shoes '), 'shoes');
  assert.throws(() => parseSearchTerm('a'.repeat(101)), is400);
  assert.throws(() => parseSearchTerm(['a', 'b']), is400);
  assert.equal(escapeLike('50%_off!'), '50!%!_off!!');

  assert.deepEqual([...parseIncludes('categories', ['categories'])], ['categories']);
  assert.equal(parseIncludes(undefined, ['categories']).size, 0);
  assert.throws(() => parseIncludes('secrets', ['categories']), is400);
});

test('buildPagination', () => {
  assert.deepEqual(buildPagination(1, 12, 0), { page: 1, limit: 12, total: 0, totalPages: 0 });
  assert.deepEqual(buildPagination(2, 12, 25), { page: 2, limit: 12, total: 25, totalPages: 3 });
});

test('toProduct keeps BIGINT ids as strings, DECIMAL as number, and never invents values', () => {
  const product = toProduct(
    {
      id: '9007199254740993',
      storeId: '3',
      sku: 'SKU-1',
      title: 'Widget',
      category: null,
      price: '19.90',
      stockQty: 0,
      createdAt: new Date('2026-01-01T00:00:00Z'),
    },
    'USD'
  );
  assert.equal(product.id, '9007199254740993');
  assert.equal(product.price, 19.9);
  assert.equal(product.inStock, false);
  assert.equal(product.createdAt, '2026-01-01T00:00:00.000Z');
  assert.equal(product.category, null);
  for (const key of ['description', 'image', 'rating', 'reviews', 'compareAt', 'badge']) {
    assert.equal(product[key], null, key);
  }
  assert.deepEqual(product.images, []);
});

test('toStore never serializes tenantId and always exposes frontend fields', () => {
  const store = toStore({ id: '7', tenantId: 99, slug: 's', name: 'S', currency: 'USD', createdAt: new Date(), productCount: 4 });
  assert.equal('tenantId' in store, false);
  assert.equal('tenant_id' in store, false);
  assert.equal(store.productCount, 4);
  assert.equal(store.logo, null);
  assert.deepEqual(store.highlights, []);
  assert.equal('status' in store, false);
});

test('toProductDetail embeds a store summary without tenant data', () => {
  const detail = toProductDetail({
    id: '5', storeId: '2', tenantId: 9, sku: 'A', title: 'T', category: 'C', price: '1.00', stockQty: 3,
    createdAt: new Date(), storeSlug: 'x', storeName: 'X', storeCurrency: 'EUR',
  });
  assert.equal(detail.store.slug, 'x');
  assert.equal(detail.currency, 'EUR');
  assert.equal('tenantId' in detail, false);
  assert.equal('tenantId' in detail.store, false);
});

test('tenant scope helpers', () => {
  assert.equal(getTenantScope({}), null);
  assert.deepEqual(getTenantScope({ tenantScope: { tenantId: 5 } }), { tenantId: '5' });
  assert.equal(isInScope(null, 1), true);
  assert.equal(isInScope({ tenantId: '5' }, 5), true);
  assert.equal(isInScope({ tenantId: '5' }, 6), false);
});

function mockRes() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('errorHandler hides internal details in production and shows AppError messages', (t) => {
  t.mock.method(console, 'error', () => {});
  const original = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const req = { method: 'GET', originalUrl: '/x', id: 'test-id' };

    const internal = mockRes();
    errorHandler(new Error('secret database detail'), req, internal, () => {});
    assert.equal(internal.statusCode, 500);
    assert.deepEqual(internal.body, { success: false, message: 'Internal server error' });

    const client = mockRes();
    errorHandler(new AppError(404, 'Store not found'), req, client, () => {});
    assert.equal(client.statusCode, 404);
    assert.deepEqual(client.body, { success: false, message: 'Store not found' });
  } finally {
    if (original === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = original;
  }
});