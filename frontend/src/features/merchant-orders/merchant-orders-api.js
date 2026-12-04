const baseUrl = import.meta.env?.VITE_API_URL || 'http://localhost:5000'

export function merchantOrdersApi(devScope, path = '/api/merchant-orders', token) {
  async function call(suffix, { method = 'GET', body, signal } = {}) {
    const response = await fetch(baseUrl + path + suffix, {
      method, signal,
      headers: {
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(devScope ? { 'X-Dev-Tenant-Id': devScope.tenantId, 'X-Dev-Store-Id': devScope.storeId } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) throw Object.assign(new Error(data.message || 'Merchant orders are unavailable.'), { status: response.status })
    return data
  }

  return {
    list: (page, status, signal) => {
      const query = new URLSearchParams({ page: String(page), limit: '20' })
      if (status) query.set('status', status)
      return call('?' + query, { signal })
    },
    details: (id, signal) => call('/' + encodeURIComponent(id), { signal }),
    transition: (id, expectedStatus, status, cashCollected = false) => call('/' + encodeURIComponent(id) + '/status', {
      method: 'PATCH', body: { expectedStatus, status, ...(cashCollected ? { cashCollected } : {}) },
    }),
  }
}
