export function orderLabel(value) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : 'Unavailable'
}

export function orderMoney(value, currency) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(Number(value))
}

export function orderDate(value) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

export function orderPaymentMethod(method) {
  const names = { mock_card: 'Mock Online Payment', cod: 'Cash on Delivery', card: 'Card', paypal: 'PayPal', bank_transfer: 'Bank transfer', wallet: 'Wallet' }
  return names[method] ?? 'Unavailable'
}
