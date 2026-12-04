import assert from 'node:assert/strict'
import { test } from 'node:test'
import { merchantOrdersApi } from '../src/features/merchant-orders/merchant-orders-api.js'

test('prepares filtered pagination and a guarded fulfillment request', async (suite) => {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    calls.push({ url: new URL(url), options })
    return new Response(JSON.stringify({ orders: [], hasMore: false }), { status: 200 })
  }
  suite.after(() => { globalThis.fetch = original })
  const api = merchantOrdersApi()
  await api.list(3, 'paid')
  assert.equal(calls[0].url.searchParams.get('page'), '3')
  assert.equal(calls[0].url.searchParams.get('status'), 'paid')
  assert.equal(calls[0].options.credentials, 'include')
  assert.equal(calls[0].options.headers['X-Dev-Store-Id'], undefined)
  await api.transition(121, 'paid', 'fulfilled')
  assert.equal(calls[1].url.pathname, '/api/merchant-orders/121/status')
  assert.deepEqual(JSON.parse(calls[1].options.body), { expectedStatus: 'paid', status: 'fulfilled' })
})
