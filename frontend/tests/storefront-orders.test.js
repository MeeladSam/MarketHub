import assert from 'node:assert/strict'
import { test } from 'node:test'
import { orderSearch, orderStore, storefrontCartPath } from '../src/features/order-integration/order-navigation.js'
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
