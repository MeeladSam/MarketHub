import { useEffect, useRef, useState } from 'react'
import { getCheckoutKey, money, pendingCheckout } from './checkout-api.js'
import { OrderMessage, PageHeading } from '../../components/orders/OrderUi.jsx'
import CountrySelect from '../../components/orders/CountrySelect.jsx'
import { makePayment } from './mock-payment.js'
import PaymentFields from './PaymentFields.jsx'
import './checkout.css'

export default function CheckoutPage({ api, contextKey, onPlaced, onBack, quotePath, recoverable = false }) {
  const recoveryStore = recoverable ? pendingCheckout(contextKey) : null
  const [recovery, setRecovery] = useState(() => recoveryStore?.read() ?? null)
  const [quote, setQuote] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(!recovery)
  const [quoteAttempt, setQuoteAttempt] = useState(0)
  const [needsQuote, setNeedsQuote] = useState(false)
  const [pending, setPending] = useState(false)
  const [method, setMethod] = useState(recovery?.method || '')
  const inFlight = useRef(false)

  useEffect(() => {
    if (recovery) return
    const controller = new AbortController()
    api.quote(controller.signal).then((result) => {
      if (!controller.signal.aborted) {
        setQuote(result)
        setNeedsQuote(false)
      }
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause.message)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [api, quoteAttempt, recovery])

  function refreshQuote() {
    setError('')
    setLoading(true)
    setQuoteAttempt(attempt => attempt + 1)
  }

  async function placeOrder(event) {
    event.preventDefault()
    if (inFlight.current || loading || needsQuote || (!quote && !recovery)) return
    inFlight.current = true
    setPending(true)
    setError('')
    const fields = new FormData(event.currentTarget)
    const shipping = recovery?.shipping ?? {
      shippingCity: String(fields.get('city')).trim(),
      shippingCountry: String(fields.get('country')).trim().toUpperCase(),
    }
    let attempt = null
    let clearKey
    try {
      const card = Object.fromEntries(['holder', 'number', 'expiration', 'cvv'].map((name) =>
        [name, String(fields.get('demo-' + name) ?? '')]))
      const paymentMethod = recovery?.method || method
      const payment = makePayment(paymentMethod, card)
      let key = recovery?.key
      if (!key) {
        const context = [contextKey, quote.cartFingerprint || quote.items.map(({ productId, quantity }) => [productId, quantity])]
        const request = await getCheckoutKey(context, shipping)
        key = request.key
        clearKey = request.clear
      }
      const acceptedQuote = recovery ?? quote
      if (recoveryStore) {
        const record = {
          key, cartFingerprint: acceptedQuote.cartFingerprint, shipping, method: paymentMethod,
          total: acceptedQuote.total, currency: acceptedQuote.currency,
        }
        recoveryStore.save(record)
        attempt = record
      }
      const order = await api.place(shipping, key, acceptedQuote, payment)
      const titles = new Map((quote?.items || []).map((item) => [item.productId, item.title]))
      recoveryStore?.clear()
      clearKey?.()
      onPlaced({ ...order, items: order.items.map((item) => ({ ...item, title: titles.get(item.productId) })) })
    } catch (cause) {
      if (attempt && (!cause.status || cause.status >= 500 || cause.status === 401 || cause.status === 403)) {
        setRecovery(attempt)
        setError('The order result is uncertain. Retry the same checkout to recover it without placing a duplicate.')
      } else {
        if (attempt) {
          recoveryStore.clear()
          if (recovery) {
            setRecovery(null)
            setLoading(true)
          }
        }
        if (cause.code === 'STALE_QUOTE') setNeedsQuote(true)
        setError(cause.message)
      }
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  const back = onBack
    ? <button className="mh-button mh-button--outline" type="button" onClick={onBack}>Back to cart</button>
    : quotePath && <a className="mh-button mh-button--outline" href={quotePath}>Checkout setup</a>

  return (
    <section className="mh-page">
      <PageHeading title="Checkout" description="Review your items and enter your shipping information." action={back} />
      {loading && <OrderMessage type="loading">Checking items and prices…</OrderMessage>}
      {error && <OrderMessage type="error">{error}</OrderMessage>}
      {!loading && !recovery && (needsQuote || (!quote && error)) &&
        <button className="mh-button mh-button--outline" type="button" onClick={refreshQuote}>Review updated quote</button>}
      {recovery && <OrderMessage>
        A previous submission needs a result. Retry the original checkout
        {recovery.total && /^[A-Z]{3}$/.test(recovery.currency) ? ' for ' + money(recovery.total, recovery.currency) : ''}.
      </OrderMessage>}
      {(quote || recovery) && (
        <div className="mh-checkout-grid">
          <form className="mh-card mh-checkout-form" onSubmit={placeOrder}>
            <h2>Shipping information</h2>
            {recovery ? <p>{recovery.shipping.shippingCity}, {recovery.shipping.shippingCountry}</p> : <div className="mh-shipping-fields">
              <div className="mh-field">
                <label htmlFor="checkout-city">City</label>
                <input id="checkout-city" name="city" autoComplete="address-level2"
                  maxLength={80} required disabled={pending} />
              </div>
              <CountrySelect disabled={pending} />
            </div>}
            <PaymentFields method={recovery?.method || method} onMethodChange={setMethod} lockedMethod={Boolean(recovery)}
              disabled={pending || loading || needsQuote} />
            <button className="mh-button" type="submit" disabled={pending || loading || needsQuote}>
              {pending ? 'Checking order…' : recovery ? 'Retry previous checkout' : 'Place order'}
            </button>
          </form>
          {quote && !recovery && <section className="mh-card mh-checkout-summary" aria-labelledby="summary-heading">
            <h2 id="summary-heading">Order summary</h2>
            <ul className="mh-lines">
              {quote.items.map((item) => (
                <li key={item.productId}>
                  <div><strong>{item.title}</strong><small>{item.quantity} × {money(item.unitPrice, quote.currency)}</small></div>
                  <span>{money(item.lineTotal, quote.currency)}</span>
                </li>
              ))}
            </ul>
            <dl className="mh-totals">
              <div><dt>Subtotal</dt><dd>{money(quote.subtotal, quote.currency)}</dd></div>
              <div><dt>Total ({quote.currency})</dt><dd>{money(quote.total, quote.currency)}</dd></div>
            </dl>
          </section>}
        </div>
      )}
    </section>
  )
}
