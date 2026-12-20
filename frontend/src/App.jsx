import { Link, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import './styles/catalog.css'
import MarketLayout from './components/common/MarketLayout.jsx';
import ScrollToTop from './components/common/ScrollToTop.jsx';
import HomePage from './pages/HomePage.jsx';
import StoresPage from './pages/StoresPage.jsx';
import StorePage from './pages/StorePage.jsx';
import ProductPage from './pages/ProductPage.jsx';

import NotFoundPage from './pages/NotFoundPage.jsx';

import StoreAccessManager from './components/admin/StoreAccessManager.jsx'
import ProductsPage from './features/product-management/ProductsPage.jsx'
import InventoryPage from './features/inventory/InventoryPage.jsx'
import MonitoringPage from './features/monitoring/MonitoringPage.jsx'
import AnalyticsPage from './features/analytics/AnalyticsPage.jsx'

import { useState, useContext } from 'react'

import { AuthContext } from './context/auth-context'
import { AuthProvider } from './context/AuthContext'

import Login from './pages/Login'
import Register from './pages/Register'
import Profile from './pages/Profile'
import Cart from './pages/Cart'
import AccountManagement from './pages/AccountManagement'

import './App.css'
import OrderJourney from './features/order-integration/OrderJourney.jsx'
import { orderPages, orderSearch, orderStore } from './features/order-integration/order-navigation.js'

const pages = [
  'login',
  'register',
  'profile',
  'cart',
  'accounts',
  'analytics',
  'products',
  'inventory',
  'monitoring',
  'store-access',
  ...orderPages
]

function StoreCart({ token, navigate }) {
  const [input, setInput] = useState(orderStore)
  const storeId = orderStore()
  const [error, setError] = useState('')

  function selectStore(event) {
    event.preventDefault()

    const id = input.trim()

    if (!orderStore(orderSearch(id))) {
      setError('Invalid store ID.')
      return
    }

    setError('')
    navigate('cart', orderSearch(id))
  }

  return (
    <section>
      <form onSubmit={selectStore}>
        <div>
          <label htmlFor="storeId">Store ID</label>

          <input
            id="storeId"
            value={input}
            onChange={event => setInput(event.target.value)}
            required
          />
        </div>

        <button type="submit">
          Select Store
        </button>
      </form>

      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}

      {storeId && (
        <nav aria-label="Store orders">
          <button type="button" onClick={() => navigate('checkout', orderSearch(storeId))}>Checkout</button>
          <button type="button" onClick={() => navigate('customer-orders', orderSearch(storeId))}>My orders</button>
        </nav>
      )}
      <Cart
        key={storeId}
        storeId={storeId}
        token={token}
      />
    </section>
  )
}

function MarketHubApp({ page }) {
  const {
    user,
    token,
    isAuthenticated,
    logout
  } = useContext(AuthContext)

  const go = useNavigate()
  const { state } = useLocation()
  const [confirmation, setConfirmation] = useState(null)
  const [logoutError, setLogoutError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)

  const accountManagementEnabled =
    import.meta.env.VITE_ENABLE_ACCOUNT_MANAGEMENT === 'true'

  const canManageAccounts =
    isAuthenticated &&
    accountManagementEnabled &&
    user?.role === 'admin'

  function navigate(nextPage, search = ['cart', 'profile', 'analytics', 'products', 'inventory', ...orderPages].includes(nextPage) ? orderSearch(orderStore()) : '') {
    const url = '/' + nextPage + search
    const keepSelection = !isAuthenticated && ['login', 'register'].includes(nextPage)
    go(url, { state: keepSelection ? state : null })
  }

  async function handleLogout() {
    if (loggingOut) return

    setLogoutError('')
    setLoggingOut(true)

    try {
      await logout()
      setConfirmation(null)
      navigate('login')
    } catch (err) {
      setLogoutError(err.message)
    } finally {
      setLoggingOut(false)
    }
  }

  function handleLoginSuccess(loggedInUser) {
    if (loggedInUser.role === 'customer' && /^\/store\/[\w-]+(?:\/product\/[1-9]\d{0,19})?$/.test(state?.returnTo)) {
      go(state.returnTo, { replace: true, state: { quantity: state.quantity } })
      return
    }
    if (['products', 'inventory', 'analytics', 'monitoring', 'store-access'].includes(page) || orderPages.includes(page) || (page === 'cart' && orderStore())) return
    if (
      loggedInUser.role === 'admin' &&
      accountManagementEnabled
    ) {
      navigate('accounts')
    } else if (loggedInUser.role === 'admin') {
      navigate('store-access')
    } else if (loggedInUser.role === 'merchant') {
      navigate('products')
    } else {
      navigate('profile')
    }
  }

  function renderPage() {
    if (!isAuthenticated) {
      if (page === 'register') {
        return (
          <Register onSuccess={() => navigate('login')} />
        )
      }

      return <Login onSuccess={handleLoginSuccess} />
    }

    if (orderPages.includes(page)) {
      return <OrderJourney page={page} token={token} user={user} order={confirmation} navigate={navigate}
        onPlaced={(placed) => {
          setConfirmation(placed)
          navigate('order-confirmation', orderSearch(placed.storeId, placed.result.orderId))
        }} />
    }

    if (page === 'monitoring') {
      return user.role === 'admin' ? <MonitoringPage token={token} /> : <p role="alert">Access denied.</p>
    }
    if (['products', 'inventory', 'analytics'].includes(page)) {
      const StorePage = { products: ProductsPage, inventory: InventoryPage, analytics: AnalyticsPage }[page]
      if (user.role !== 'merchant') {
        return <p role="alert">Access denied.</p>
      }

      const storeId = orderStore()

      return (
        <section>
          <form onSubmit={event => {
            event.preventDefault()
            const selected = new FormData(event.currentTarget).get('storeId')
            if (orderStore(orderSearch(selected))) {
              navigate(page, orderSearch(selected))
            }
          }}>
            <label>
              Store ID
              <input name="storeId" defaultValue={storeId}
                type="number" min="1" max="4294967295" required />
            </label>
            <button type="submit">Select Store</button>
          </form>
          {storeId && <StorePage key={user.id + ':' + storeId}
            token={token} storeId={storeId} />}
        </section>
      )
    }

    if (page === 'store-access') {
      return user.role === 'admin'
        ? <StoreAccessManager key={token} token={token} />
        : <p role="alert">Access denied.</p>
    }

    if (page === 'accounts') {
      if (!canManageAccounts) {
        return (
          <section>
            <h1>Account Management</h1>
            <p role="alert" className="error-message">
              You do not have permission to access this page.
            </p>
          </section>
        )
      }

      return <AccountManagement />
    }

    if (user.role !== 'customer') {
      return (
        <section>
          <h1>Welcome, {user.fullName}</h1>
          <p>Account role: {user.role}</p>
        </section>
      )
    }

    if (page === 'cart') {
      return <StoreCart key={user.id + ":" + orderStore()} token={token} navigate={navigate} />
    }

    return <Profile key={user.id} />
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <Link to="/" className="market-link"><h2>MarketHub</h2></Link>

        <nav aria-label="Main navigation">
          <button type="button" onClick={() => go('/stores')}>Stores</button>
          {!isAuthenticated ? (
            <>
              <button
                type="button"
                className={page !== 'register' ? 'active' : ''}
                onClick={() => navigate('login')}
              >
                Login
              </button>

              <button
                type="button"
                className={page === 'register' ? 'active' : ''}
                onClick={() => navigate('register')}
              >
                Register
              </button>
            </>
          ) : (
            <>
              {user.role === 'customer' && (
                <>
                  <button
                    type="button"
                    className={page === 'profile' ? 'active' : ''}
                    onClick={() => navigate('profile')}
                  >
                    My Profile
                  </button>

                  <button
                    type="button"
                    className={page === 'cart' ? 'active' : ''}
                    onClick={() => navigate('cart')}
                  >
                    Shopping Cart
                  </button>
                </>
              )}

              {user.role === 'customer' && <button type="button" onClick={() => navigate('customer-orders')}>My Orders</button>}
              {user.role === 'merchant' && <button type="button" onClick={() => navigate('merchant-orders')}>Merchant Orders</button>}
              {user.role === 'merchant' && (
                <button type="button"
                  className={page === 'analytics' ? 'active' : ''}
                  onClick={() => navigate('analytics')}>
                  Sales Analytics
                </button>
              )}
              {user.role === 'merchant' && <>
                <button type="button" onClick={() => navigate('products')}>Products</button>
                <button type="button" onClick={() => navigate('inventory')}>Inventory</button>
              </>}
              {user.role === 'admin' && <button type="button" onClick={() => navigate('monitoring')}>Monitoring</button>}
              {user.role === 'admin' && (
                <button type="button"
                  className={page === 'store-access' ? 'active' : ''}
                  onClick={() => navigate('store-access')}>
                  Store Access
                </button>
              )}
              {canManageAccounts && (
                <button
                  type="button"
                  className={page === 'accounts' ? 'active' : ''}
                  onClick={() => navigate('accounts')}
                >
                  Manage Accounts
                </button>
              )}

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
              >
                {loggingOut ? 'Logging out...' : 'Logout'}
              </button>
            </>
          )}
        </nav>
      </header>

      <main className={[...orderPages, 'products', 'inventory', 'analytics', 'monitoring', 'store-access'].includes(page) && isAuthenticated ? "app-content app-content--orders" : "app-content"}>
        {isAuthenticated && (
          <p className="welcome-message">
            Signed in as {user.fullName}
          </p>
        )}

        {logoutError && (
          <p role="alert" className="error-message">
            {logoutError}
          </p>
        )}

        {renderPage()}
      </main>

      <footer className="app-footer">
        MarketHub | Multi-Tenant eCommerce Platform
      </footer>
    </div>
  )
}

function App() {
  return (
    <AuthProvider>
      <ScrollToTop />
      <Routes>
        {pages.map(page => <Route key={page} path={'/' + page} element={<MarketHubApp page={page} />} />)}
        <Route path="/admin" element={<Navigate to="/store-access" replace />} />
        <Route element={<div className="marketplace"><MarketLayout /></div>}>
          <Route path="/" element={<HomePage />} />
          <Route path="/stores" element={<StoresPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route path="/store/:slug" element={<div className="marketplace"><StorePage /></div>} />
        <Route path="/store/:slug/product/:productId" element={<div className="marketplace"><ProductPage /></div>} />
      </Routes>
    </AuthProvider>
  )
}

export default App
