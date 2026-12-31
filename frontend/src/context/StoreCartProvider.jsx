import { useContext, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AuthContext } from './auth-context.js'
import CartContext from './cartContext.js'
import { apiRequest } from '../services/api.js'
import { apiGet } from '../services/api/httpClient.js'
import { adaptProduct } from '../services/api/adapters.js'
import { canPurchase, getMaxQuantity } from '../utils/cart.js'

// StoreShell remounts this provider when either the store or the account changes.
export default function StoreCartProvider({ store, children }) {
  const { user, token } = useContext(AuthContext)
  const navigate = useNavigate()
  const customer = user?.role === 'customer'
  const url = '/api/cart/' + store.id
  const [cart, setCart] = useState({ items: [], totalItems: 0 })
  const [products, setProducts] = useState({})
  const [loading, setLoading] = useState(customer)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const pendingAdd = useRef(null)

  useEffect(() => {
    if (!customer) return
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      const current = await apiRequest(url, { token, signal })
      if (signal.aborted) return
      setCart(current)
      if (!current.items.length) return
      const ids = current.items.map(item => item.productId).join(',')
      const rows = await apiGet('/api/catalog/stores/' + store.id + '/cart-products', { params: { ids }, signal })
      if (!signal.aborted) setProducts(Object.fromEntries(rows.map(row => [row.id, adaptProduct(row, store.slug)])))
    }
    load().catch(err => {
      if (!signal.aborted) setError(err.message)
    }).finally(() => {
      if (!signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [customer, token, url, store.id, store.slug])

  async function mutate(method, path, body) {
    if (!customer || loading || inFlight.current) return false
    inFlight.current = true
    setLoading(true)
    setError('')
    try {
      if (method === 'POST') {
        const signature = JSON.stringify(body)
        if (pendingAdd.current?.signature !== signature) {
          pendingAdd.current = { signature, key: crypto.randomUUID() }
        }
      } else pendingAdd.current = null
      const result = await apiRequest(url + path, {
        method, token, body, idempotencyKey: pendingAdd.current?.key
      })
      pendingAdd.current = null
      setCart(result.cart)
      return true
    } catch (err) {
      if (err.status >= 400 && err.status < 500) pendingAdd.current = null
      setError(err.message)
      return false
    } finally {
      inFlight.current = false
      setLoading(false)
    }
  }

  function getQuantity(storeId, id) {
    if (storeId !== store.id) return 0
    return cart.items.find(item => String(item.productId) === id)?.quantity ?? 0
  }

  async function addItem(storeId, product, quantity) {
    if (storeId !== store.id || product.storeId !== store.id || !canPurchase(product.id)) return false
    if (!user) {
      navigate('/login', { state: { returnTo: '/store/' + store.slug + '/product/' + product.id, quantity } })
      return false
    }
    if (quantity + getQuantity(storeId, product.id) > getMaxQuantity(product)) {
      setError('This quantity exceeds the available stock or order limit.')
      return false
    }
    const ok = await mutate('POST', '/items', { productId: product.id, quantity })
    if (ok) setProducts(current => ({ ...current, [product.id]: product }))
    return ok
  }

  const lines = cart.items.map(({ productId, quantity }) => ({
    product: products[productId] ?? { id: productId, name: 'Unavailable product', currency: store.currency },
    quantity
  }))
  const value = {
    loading, error, canShop: !user || customer, guest: !user, lines, count: cart.totalItems,
    getQuantity, addItem,
    setQuantity: (id, quantity) => mutate('PATCH', '/items/' + id, { quantity }),
    removeItem: id => mutate('DELETE', '/items/' + id),
    clearStore: () => mutate('DELETE', '')
  }
  return <CartContext.Provider value={value}>
    {error && <div role="alert" className="cart-warning">{error}</div>}
    {children}
  </CartContext.Provider>
}
