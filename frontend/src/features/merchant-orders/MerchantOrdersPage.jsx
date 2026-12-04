import { useEffect, useRef, useState } from 'react'
import PaymentSummary from '../checkout/PaymentSummary.jsx'
import { paymentMethodLabel, paymentStatusLabel } from '../checkout/payment-labels.js'
import { money } from '../checkout/checkout-api.js'
import '../checkout/checkout.css'
import './merchant-orders.css'

const statuses = ['pending', 'confirmed', 'processing', 'paid', 'fulfilled', 'shipped', 'delivered', 'cancelled', 'refunded']

export default function MerchantOrdersPage({ api }) {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [list, setList] = useState(null)
  const [selected, setSelected] = useState(null)
  const [details, setDetails] = useState(null)
  const [error, setError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [revision, refresh] = useState(0)
  const [saving, setSaving] = useState(false)
  const [cashCollected, setCashCollected] = useState(false)
  const inFlight = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    api.list(page, status, controller.signal).then(setList).catch((cause) => {
      if (!controller.signal.aborted) setError(cause.message)
    })
    return () => controller.abort()
  }, [api, page, status, revision])

  useEffect(() => {
    if (selected === null) return undefined
    const controller = new AbortController()
    api.details(selected, controller.signal).then(setDetails).catch((cause) => {
      if (!controller.signal.aborted) setDetailError(cause.message)
    })
    return () => controller.abort()
  }, [api, selected])

  function changePage(value) {
    setError('')
    setList(null)
    setPage(value)
  }

  function select(id) {
    setCashCollected(false)
    setDetailError('')
    setDetails(null)
    setSelected(id)
  }

  async function advance() {
    if (inFlight.current || (details.requiresCashConfirmation && !cashCollected)) return
    inFlight.current = true
    setSaving(true)
    setDetailError('')
    try {
      setDetails(await api.transition(details.id, details.status, details.nextStatus, details.requiresCashConfirmation && cashCollected))
      refresh((value) => value + 1)
    } catch (cause) {
      setDetailError(cause.message)
      if (cause.status === 409) {
        try { setDetails(await api.details(details.id)) } catch (refreshError) { setDetailError(refreshError.message) }
        refresh((value) => value + 1)
      }
    } finally {
      inFlight.current = false
      setCashCollected(false)
      setSaving(false)
    }
  }

  return (
    <main className="mh-order-page">
      <h1>Merchant orders</h1>
      <section className="mh-order-panel">
        <label htmlFor="merchant-status">Order status</label>
        <select id="merchant-status" value={status} onChange={(event) => {
          if (status === event.target.value) return
          changePage(1)
          setStatus(event.target.value)
        }}>
          <option value="">All statuses</option>
          {statuses.map((name) => <option value={name} key={name}>{name}</option>)}
        </select>
        {error && <p role="alert" className="mh-order-error">{error}</p>}
        {!list && !error && <p role="status">Loading orders…</p>}
        {list && list.orders.length === 0 && <p>No orders match this filter.</p>}
        {list?.orders.length > 0 && (
          <div className="mh-orders-table">
            <table>
              <thead><tr><th>Order</th><th>Order status</th><th>Payment status</th><th>Payment method</th><th>Placed</th><th>Total</th></tr></thead>
              <tbody>{list.orders.map((order) => (
                <tr key={order.id}>
                  <td><button type="button" disabled={saving || selected === order.id} onClick={() => select(order.id)}>{order.order_number}</button></td>
                  <td>{paymentStatusLabel(order.status)}</td>
                  <td>{paymentStatusLabel(order.payment?.status)}</td>
                  <td>{paymentMethodLabel(order.payment?.method)}</td>
                  <td>{new Date(order.created_at).toLocaleDateString()}</td>
                  <td>{money(order.total, order.currency)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <nav className="mh-orders-pagination" aria-label="Merchant order pages">
          <button type="button" disabled={page === 1 || !list} onClick={() => changePage(page - 1)}>Previous</button>
          <span>Page {page}</span>
          <button type="button" disabled={!list?.hasMore} onClick={() => changePage(page + 1)}>Next</button>
        </nav>
      </section>
      {selected !== null && (
        <section className="mh-order-panel mh-merchant-detail">
          <h2>Order details</h2>
          {detailError && <p className="mh-order-error" role="alert">{detailError}</p>}
          {!details && !detailError && <p role="status">Loading details…</p>}
          {details && <>
            <p>{details.order_number}</p>
            <p>Order status: {paymentStatusLabel(details.status)}</p>
            <PaymentSummary payment={details.payment} />
            <p>{details.first_name} {details.last_name} · {[details.shipping_city, details.shipping_country].filter(Boolean).join(', ')}</p>
            <ul className="mh-order-lines">
              {details.items.map((item) => (
                <li key={item.product_id}>
                  <span>{item.title} × {item.quantity}</span>
                  <span>{money(item.line_total, details.currency)}</span>
                </li>
              ))}
            </ul>
            <dl className="mh-order-costs"><div><dt>Total</dt><dd>{money(details.total, details.currency)}</dd></div></dl>
            {details.requiresCashConfirmation && (
              <label className="mh-cash-confirmation">
                <input type="checkbox" checked={cashCollected} disabled={saving} onChange={(event) => setCashCollected(event.target.checked)} />
                Cash collected
              </label>
            )}
            {details.nextStatus && <button type="button" onClick={advance} disabled={saving || (details.requiresCashConfirmation && !cashCollected)}>
              {saving ? 'Saving…' : 'Mark as ' + details.nextStatus}
            </button>}
          </>}
        </section>
      )}
    </main>
  )
}
