import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makePayment, demoCardFields } from '../src/features/checkout/mock-payment.js'
import { checkoutApi } from '../src/features/checkout/checkout-api.js'

test('validates demo fields before submitting and accepts the expiry month', () => {
  const today = new Date('2026-12-04T12:00:00Z')
  const card = { ...demoCardFields('approved', today), expiration: '12/26' }
  assert.equal(makePayment('mock_card', card, today).card.number, '4242424242424242')
  assert.throws(() => makePayment('mock_card', { ...card, number: '4242424242424241' }, today), /valid test card/)
  assert.throws(() => makePayment('mock_card', { ...card, number: '4111111111111111' }, today), /documented demo/)
  assert.throws(() => makePayment('mock_card', { ...card, expiration: '11/26' }, today), /expired/)
  assert.throws(() => makePayment('mock_card', { ...card, cvv: 'x12' }, today), /CVV/)
  assert.throws(() => makePayment('mock_card', { ...card, holder: ' ' }, today), /cardholder/)
  assert.equal(makePayment('mock_card', demoCardFields('declined', today), today).method, 'mock_card')
})

test('cash on delivery sends no card fields and uses the same checkout API', async (suite) => {
  const saved = globalThis.fetch
  suite.after(() => { globalThis.fetch = saved })
  globalThis.fetch = async (_url, request) => {
    assert.deepEqual(JSON.parse(request.body), {
      shippingCity: 'Nablus', shippingCountry: 'PS', cartFingerprint: 'quote', payment: { method: 'cod' },
    })
    assert.equal(request.headers['Idempotency-Key'], 'fixture-payment-key')
    return new Response(JSON.stringify({ payment: { method: 'cod', status: 'unpaid' } }), { status: 201 })
  }
  const result = await checkoutApi().place({ shippingCity: 'Nablus', shippingCountry: 'PS' },
    'fixture-payment-key', { cartFingerprint: 'quote' }, makePayment('cod', demoCardFields('approved')))
  assert.equal(result.payment.status, 'unpaid')
})
