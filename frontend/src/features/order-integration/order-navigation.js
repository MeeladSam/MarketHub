export const orderPages = ['checkout', 'order-confirmation', 'customer-orders', 'merchant-orders']

export function orderStore(search = window.location.search) {
  const value = new URLSearchParams(search).get('storeId') || ''
  return /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 4294967295 ? value : ''
}

export function orderSearch(storeId, orderId) {
  const query = new URLSearchParams({ storeId })
  if (orderId) query.set('orderId', orderId)
  return '?' + query
}

export function storefrontCartPath(storeId) {
  const search = orderSearch(storeId)
  if (!orderStore(search)) throw new RangeError('Invalid storefront store ID')
  return '/cart' + search
}
