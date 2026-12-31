import { useState } from 'react'
import { demoCardFields } from './mock-payment.js'

export default function PaymentFields({ method, onMethodChange, disabled, lockedMethod = false }) {
  const [card, setCard] = useState({ holder: '', number: '', expiration: '', cvv: '' })

  function changeMethod(event) {
    setCard({ holder: '', number: '', expiration: '', cvv: '' })
    onMethodChange(event.target.value)
  }

  const field = (name) => ({
    name: 'demo-' + name,
    value: card[name],
    onChange: (event) => setCard({ ...card, [name]: event.target.value }),
    autoComplete: 'off',
    required: true,
  })

  return (
    <fieldset className="mh-payment-fields" disabled={disabled}>
      <legend>Payment method</legend>
      <div className="mh-payment-choices">
      <label className="mh-payment-choice">
        <input type="radio" name="payment-method" value="mock_card" checked={method === 'mock_card'}
          onChange={changeMethod} disabled={lockedMethod} required />
        Mock Online Payment
      </label>
      <label className="mh-payment-choice">
        <input type="radio" name="payment-method" value="cod" checked={method === 'cod'}
          onChange={changeMethod} disabled={lockedMethod} required />
        Cash on Delivery
      </label>
      </div>
      {method === 'cod' && <p>Pay in cash when your order is delivered.</p>}
      {method === 'mock_card' && (
        <div className="mh-demo-card">
          <p id="payment-demo-note">Simulation only. Use the demo cards below. Never enter real card details.</p>
          <div className="mh-demo-actions">
            <button type="button" className="mh-button mh-button--outline mh-button--small" onClick={() => setCard(demoCardFields('approved'))}>Use approved demo card</button>
            <button type="button" className="mh-button mh-button--outline mh-button--small" onClick={() => setCard(demoCardFields('declined'))}>Use declined demo card</button>
          </div>
          <div className="mh-field">
            <label htmlFor="demo-holder">Demo cardholder name</label>
            <input id="demo-holder" maxLength={100} {...field('holder')} />
          </div>
          <div className="mh-field">
            <label htmlFor="demo-number">Demo card number</label>
            <input id="demo-number" inputMode="numeric" maxLength={32} aria-describedby="payment-demo-note" {...field('number')} />
          </div>
          <div className="mh-demo-expiry">
            <div className="mh-field">
              <label htmlFor="demo-expiration">Demo expiration (MM/YY)</label>
              <input id="demo-expiration" inputMode="text" placeholder="MM/YY" maxLength={5} {...field('expiration')} />
            </div>
            <div className="mh-field">
              <label htmlFor="demo-cvv">Demo CVV</label>
              <input id="demo-cvv" type="password" inputMode="numeric" maxLength={4} {...field('cvv')} />
            </div>
          </div>
        </div>
      )}
    </fieldset>
  )
}
