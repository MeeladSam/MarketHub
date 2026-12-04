import { useEffect, useRef, useState } from 'react'
import { getCheckoutKey, money } from './checkout-api.js'
import { makePayment } from './mock-payment.js'
import PaymentFields from './PaymentFields.jsx'
import './checkout.css'

export default function CheckoutPage({ api, contextKey, onPlaced, onBack, quotePath = '/cart' }) {
  const [quote, setQuote] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [method, setMethod] = useState('')
  const inFlight = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    api.quote(controller.signal).then(setQuote).catch((cause) => {
      if (!controller.signal.aborted) setError(cause.message)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [api])

  async function placeOrder(event) {
    event.preventDefault()
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    setError('')
    const fields = new FormData(event.currentTarget)
    const shipping = {
      shippingCity: String(fields.get('city')).trim(),
      shippingCountry: String(fields.get('country')).trim().toUpperCase(),
    }
    try {
      const card = Object.fromEntries(['holder', 'number', 'expiration', 'cvv'].map((name) =>
        [name, String(fields.get('demo-' + name) ?? '')]))
      const payment = makePayment(method, card)
      const context = [contextKey, quote.cartFingerprint || quote.items.map(({ productId, quantity }) => [productId, quantity]), method]
      const request = await getCheckoutKey(context, shipping)
      const order = await api.place(shipping, request.key, quote, payment)
      onPlaced({ ...order, items: order.items.map((item) => ({ ...item, title: quote.items.find((line) => line.productId === item.productId)?.title })) })
      request.clear()
    } catch (cause) {
      setError(cause.message)
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return (
    <main className="mh-order-page">
      {onBack ? <button type="button" onClick={onBack}>Back to cart</button> : <a href={quotePath}>Back to cart</a>}
      <h1>Checkout</h1>
      {loading && <p role="status">Checking items and prices…</p>}
      {error && <p className="mh-order-error" role="alert">{error}</p>}
      {quote && (
        <div className="mh-checkout-layout">
          <form className="mh-order-panel" onSubmit={placeOrder}>
            <h2>Shipping information</h2>
            <label htmlFor="checkout-city">City</label>
            <input id="checkout-city" name="city" autoComplete="address-level2" maxLength={80} required disabled={pending} />
            <label htmlFor="checkout-country">Country code</label>
            <input id="checkout-country" name="country" autoComplete="country" placeholder="PS" pattern="[A-Za-z]{2}" maxLength={2} required disabled={pending} />
            <PaymentFields method={method} onMethodChange={setMethod} disabled={pending} />
            <button type="submit" disabled={pending}>{pending ? 'Placing order…' : 'Place order'}</button>
          </form>
          <section className="mh-order-panel" aria-labelledby="summary-heading">
            <h2 id="summary-heading">Order summary</h2>
            <ul className="mh-order-lines">
              {quote.items.map((item) => (
                <li key={item.productId}>
                  <span>{item.title} × {item.quantity}</span>
                  <span>{money(item.lineTotal, quote.currency)}</span>
                </li>
              ))}
            </ul>
            <dl className="mh-order-costs">
              <div><dt>Subtotal</dt><dd>{money(quote.subtotal, quote.currency)}</dd></div>
              <div><dt>Total ({quote.currency})</dt><dd>{money(quote.total, quote.currency)}</dd></div>
            </dl>
          </section>
        </div>
      )}
    </main>
  )
}
