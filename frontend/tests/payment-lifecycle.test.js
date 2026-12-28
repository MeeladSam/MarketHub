import assert from 'node:assert/strict'
import { test } from 'node:test'
import { orderProgress } from '../src/features/customer-orders/order-progress.js'
import { merchantOrdersApi } from '../src/features/merchant-orders/merchant-orders-api.js'

test('tracks fulfillment independently of payment and preserves legacy states', () => {
  const managed = { status: 'shipped', payment: { managedCheckout: true, status: 'unpaid' } }
  const progress = orderProgress(managed)
  assert.deepEqual(progress.map((step) => step.status), ['pending', 'confirmed', 'processing', 'shipped', 'delivered'])
  assert.equal(progress.find((step) => step.current).status, 'shipped')
  assert.equal(progress.filter((step) => step.complete).length, 3)
  assert.deepEqual(orderProgress({ status: 'paid', payment: { managedCheckout: false } }), [
    { status: 'paid', current: true, complete: false },
  ])
})

test('only explicit confirmation sends a boolean cash collection flag', async (suite) => {
  const saved = globalThis.fetch
  const payloads = []
  globalThis.fetch = async (url, request) => {
    assert.match(url, /\/merchant-orders\/47\/status$/)
    payloads.push(JSON.parse(request.body))
    return new Response('{}')
  }
  suite.after(() => { globalThis.fetch = saved })
  const api = merchantOrdersApi()
  await api.transition(47, 'processing', 'shipped')
  await api.transition(47, 'shipped', 'delivered', true)
  assert.deepEqual(payloads, [
    { expectedStatus: 'processing', status: 'shipped' },
    { expectedStatus: 'shipped', status: 'delivered', cashCollected: true },
  ])
})
