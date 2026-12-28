import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkoutApi, developmentCheckout, getCheckoutKey, pendingCheckout } from '../src/features/checkout/checkout-api.js'

test('parses the isolated checkout adapter without accepting price fields', () => {
  assert.deepEqual(developmentCheckout('?tenantId=1&storeId=2&customerId=3&items=101:2&total=0.01'), {
    tenantId: 1, storeId: 2, customerId: 3, items: [{ productId: 101, quantity: 2 }],
  })
  assert.equal(developmentCheckout('?tenantId=1&storeId=2&customerId=3&items=101:0'), null)
})

test('keeps a checkout key across retries and clears it only after success', async () => {
  const entries = new Map()
  const storage = { getItem: (key) => entries.get(key), setItem: (key, value) => entries.set(key, value), removeItem: (key) => entries.delete(key) }
  const shipping = { shippingCity: 'Nablus', shippingCountry: 'PS' }
  const first = await getCheckoutKey('fixture', shipping, storage)
  assert.equal((await getCheckoutKey('fixture', shipping, storage)).key, first.key)
  assert.notEqual((await getCheckoutKey('another fixture', shipping, storage)).key, first.key)
  first.clear()
  assert.notEqual((await getCheckoutKey('fixture', shipping, storage)).key, first.key)
})

test('submits shipping and a stable key and preserves backend stock conflicts', async (suite) => {
  const original = globalThis.fetch
  suite.after(() => { globalThis.fetch = original })
  globalThis.fetch = async (url, request) => {
    assert.match(url, /\/api\/checkout$/)
    assert.equal(request.headers['Idempotency-Key'], 'checkout-key-1234')
    assert.deepEqual(JSON.parse(request.body), { shippingCity: 'Nablus', shippingCountry: 'PS' })
    return new Response(JSON.stringify({ message: 'Insufficient stock' }), { status: 409 })
  }
  await assert.rejects(checkoutApi().place({ shippingCity: 'Nablus', shippingCountry: 'PS' }, 'checkout-key-1234'), {
    message: 'Insufficient stock', status: 409,
  })
})

test('keeps only the original scoped recovery metadata after a lost response', () => {
  const data = new Map()
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  }
  const recovery = pendingCheckout(['customer-a', '1'], storage)
  const record = {
    key: 'demo-recovery-key-abc', cartFingerprint: 'f'.repeat(64), shipping: { shippingCity: 'Nablus', shippingCountry: 'PS' },
    method: 'mock_card', total: '12.34', currency: 'SAR',
  }
  recovery.save({ ...record, card: { number: 'private', cvv: 'private' } })
  assert.deepEqual(pendingCheckout(['customer-a', '1'], storage).read(), record)
  assert.equal(pendingCheckout(['customer-a', '2'], storage).read(), null)
  assert.equal(pendingCheckout(['customer-b', '1'], storage).read(), null)
  assert.doesNotMatch([...data.values()].join(), /private|cvv|cardNumber/)
  recovery.clear()
  assert.equal(recovery.read(), null)
})
