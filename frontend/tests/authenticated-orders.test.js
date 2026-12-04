import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkoutApi } from '../src/features/checkout/checkout-api.js'
import { orderSearch, orderStore } from '../src/features/order-integration/order-navigation.js'

test('carries trusted token and quoted basket with an order key', async (suite) => {
  const original = globalThis.fetch
  suite.after(() => { globalThis.fetch = original })
  globalThis.fetch = async (url, request) => {
    assert.equal(new URL(url).pathname, '/api/stores/4/checkout')
    assert.equal(request.headers.Authorization, 'Bearer test-session')
    assert.equal(request.headers['Idempotency-Key'], 'fixture-checkout-key')
    assert.deepEqual(JSON.parse(request.body), { shippingCity: 'Nablus', shippingCountry: 'PS', cartFingerprint: 'fixture-fingerprint' })
    return new Response(JSON.stringify({ orderId: 301 }), { status: 201 })
  }
  const api = checkoutApi({}, '/api/stores/4/checkout', 'test-session')
  assert.deepEqual(await api.place({ shippingCity: 'Nablus', shippingCountry: 'PS' }, 'fixture-checkout-key', { cartFingerprint: 'fixture-fingerprint' }), { orderId: 301 })
  assert.equal(orderStore(orderSearch('4', 301)), '4')
  assert.equal(orderStore('?storeId=4294967296'), '')
})
