const steps = ['pending', 'confirmed', 'processing', 'shipped', 'delivered']

export function orderProgress(order) {
  const current = steps.indexOf(order.status)
  if (!order.payment?.managedCheckout || current === -1) {
    return [{ status: order.status, current: true, complete: false }]
  }
  return steps.map((status, index) => ({ status, current: index === current, complete: index < current }))
}
