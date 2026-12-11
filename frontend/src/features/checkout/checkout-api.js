const baseUrl = import.meta.env?.VITE_API_URL || 'http://localhost:5000'

async function request(url, body, options) {
  const response = await fetch(baseUrl + url, {
    method: 'POST',
    signal: options.signal,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: 'Bearer ' + options.token } : {}),
      ...(options.key ? { 'Idempotency-Key': options.key } : {}),
    },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw Object.assign(new Error(data.message || 'Checkout is unavailable. Try again.'), {
    status: response.status, code: data.code,
  })
  return data
}

export function checkoutApi(context = {}, base = '/api/checkout', token) {
  return {
    quote: (signal) => request(base + '/quote', context, { signal, token }),
    place: (shipping, key, quote, payment) => request(base, {
      ...context, ...shipping,
      ...(payment ? { payment } : {}),
      ...(quote?.cartFingerprint ? { cartFingerprint: quote.cartFingerprint } : {}),
    }, { key, token }),
  }
}

export function developmentCheckout(search) {
  const params = new URLSearchParams(search)
  const tenantId = Number(params.get('tenantId'))
  const storeId = Number(params.get('storeId'))
  const customerId = Number(params.get('customerId'))
  const items = (params.get('items') || '').split(',').map((value) => {
    const [productId, quantity] = value.split(':').map(Number)
    return { productId, quantity }
  })
  const validId = (value) => Number.isSafeInteger(value) && value > 0
  if (![tenantId, storeId, customerId].every(validId) ||
      !items.every((item) => validId(item.productId) && validId(item.quantity))) return null
  return { tenantId, storeId, customerId, items }
}

export async function getCheckoutKey(context, shipping, storage = sessionStorage) {
  const details = JSON.stringify([context, shipping.shippingCity.trim(), shipping.shippingCountry])
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(details))
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  const slot = 'markethub.checkout.request.' + hash
  const key = storage.getItem(slot) || crypto.randomUUID()
  storage.setItem(slot, key)
  return { key, clear: () => storage.removeItem(slot) }
}

export function pendingCheckout(context, storage = sessionStorage) {
  const slot = 'markethub.checkout.pending.' + JSON.stringify(context)
  return {
    read() {
      try {
        const saved = JSON.parse(storage.getItem(slot))
        return /^[A-Za-z0-9._~-]{16,128}$/.test(saved?.key || '') && /^[a-f0-9]{64}$/.test(saved?.cartFingerprint || '')
          && typeof saved?.shipping?.shippingCity === 'string' && /^[A-Z]{2}$/.test(saved.shipping.shippingCountry || '')
          && ['cod', 'mock_card'].includes(saved.method) ? saved : null
      } catch {
        return null
      }
    },
    save({ key, cartFingerprint, shipping: { shippingCity, shippingCountry }, method, total, currency }) {
      storage.setItem(slot, JSON.stringify({ key, cartFingerprint, shipping: { shippingCity, shippingCountry }, method, total, currency }))
    },
    clear() {
      storage.removeItem(slot)
    },
  }
}

export function money(amount, currency) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
  }).format(Number(amount))
}
