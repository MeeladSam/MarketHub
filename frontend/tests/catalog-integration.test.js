import test from 'node:test'
import assert from 'node:assert/strict'
import { canPurchase, getMaxQuantity } from '../src/utils/cart.js'
import { searchStoreProducts } from '../src/services/search/searchService.js'
import origin from '../src/services/apiOrigin.js'

test('checkout accepts only canonical, lossless product IDs', () => {
  for (const id of ['1', '9007199254740991']) assert.equal(canPurchase(id), true)
  for (const id of [1, '', '0', '01', '-1', '1.5', '1e3', '9007199254740992', '18446744073709551615']) {
    assert.equal(canPurchase(id), false)
  }
})

test('quantity selector respects availability and the per-line commerce limit', () => {
  assert.equal(getMaxQuantity({ stock: 3 }), 3)
  assert.equal(getMaxQuantity({ stock: 100 }), 99)
  assert.equal(getMaxQuantity({ stock: -1 }), 0)
  assert.equal(getMaxQuantity({}), 0)
})

test('search uses the public API origin, preserves filters and drops foreign rows', async t => {
  const large = '9007199254740993'
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    success: true,
    data: { hits: [{ storeId: '1', id: large }, { storeId: '2', id: '101' }], maxPage: 500 },
  }))
  const result = await searchStoreProducts({
    storeId: '1', query: ' Blue ', page: 2, limit: 20,
    filters: { categories: ['Books', 'A&B'], availability: 'in-stock' },
  })
  const [url, options] = fetch.mock.calls[0].arguments
  assert.equal(url.origin, origin)
  assert.equal(url.pathname, '/api/catalog/stores/1/products/search')
  assert.equal(options.headers.Authorization, undefined)
  assert.deepEqual(url.searchParams.getAll('category'), ['Books', 'A&B'])
  assert.equal(url.searchParams.get('available'), 'true')
  assert.equal(url.searchParams.get('q'), 'Blue')
  assert.equal(url.searchParams.get('page'), '2')
  assert.equal(result.maxPage, 500)
  assert.deepEqual(result.hits.map(row => row.id), [large])
  await assert.rejects(searchStoreProducts({}), /requires a storeId/)
  assert.equal(fetch.mock.callCount(), 1)
})
