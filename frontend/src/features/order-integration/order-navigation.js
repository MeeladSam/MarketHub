export const orderPages = ['checkout', 'order-confirmation', 'customer-orders', 'merchant-orders']

export function orderStore(search = window.location.search) {
  const value = new URLSearchParams(search).get('storeId') || ''
  return /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 4294967295 ? value : ''
}

export function orderSearch(storeId, orderId) {
  if (!storeId) return ''
  const query = new URLSearchParams({ storeId })
  if (orderId) query.set('orderId', orderId)
  return '?' + query
}

export function confirmationFromDetails(detail) {
  return {
    orderId: detail.id, orderNumber: detail.order_number, status: detail.status, payment: detail.payment,
    currency: detail.currency, subtotal: detail.subtotal, total: detail.total,
    items: detail.items.map(item => ({
      title: item.title, sku: item.sku, quantity: item.quantity, unitPrice: item.unit_price, lineTotal: item.line_total,
    })),
  }
}

export function storefrontCartPath(storeId) {
  const search = orderSearch(storeId)
  if (!orderStore(search)) throw new RangeError('Invalid storefront store ID')
  return '/cart' + search
}
