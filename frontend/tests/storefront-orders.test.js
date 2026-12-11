import assert from 'node:assert/strict'
import { test } from 'node:test'
import { confirmationFromDetails, orderSearch, orderStore, storefrontCartPath } from '../src/features/order-integration/order-navigation.js'
import { historyOrderId } from '../src/features/customer-orders/orders.api.js'

test('preserves the store from storefront into cart and order history', () => {
  const cart = new URL(storefrontCartPath(124), 'https://markethub.example')
  assert.equal(cart.pathname, '/cart')
  assert.equal(orderStore(cart.search), '124')
  const confirmation = new URL('/order-confirmation' + orderSearch('124', 1200001), cart.origin)
  assert.equal(orderStore(confirmation.search), '124')
  assert.equal(historyOrderId(confirmation.search), 1200001)
  assert.throws(() => storefrontCartPath('../another-store'), /Invalid storefront store ID/)
})

test('restores a confirmation from scoped details with the original monetary strings', () => {
  assert.deepEqual(confirmationFromDetails({
    id: 205, order_number: 'MH-PROBE', status: 'confirmed', currency: 'SAR', subtotal: '12.34', total: '12.34',
    payment: { method: 'cod', status: 'unpaid' },
    items: [{ title: 'Fixture', sku: 'FIXTURE-1', quantity: 1, unit_price: '12.34', line_total: '12.34' }],
  }), {
    orderId: 205, orderNumber: 'MH-PROBE', status: 'confirmed', currency: 'SAR', subtotal: '12.34', total: '12.34',
    payment: { method: 'cod', status: 'unpaid' },
    items: [{ title: 'Fixture', sku: 'FIXTURE-1', quantity: 1, unitPrice: '12.34', lineTotal: '12.34' }],
  })
  assert.equal(orderSearch(''), '')
})
