const methods = {
  mock_card: 'Mock Online Payment',
  cod: 'Cash on Delivery',
  card: 'Card',
  paypal: 'PayPal',
  bank_transfer: 'Bank transfer',
  wallet: 'Wallet',
}

export function paymentMethodLabel(method) {
  return methods[method] ?? 'Unavailable'
}

export function paymentStatusLabel(status) {
  return status ? status[0].toUpperCase() + status.slice(1) : 'Unavailable'
}
