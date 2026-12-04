import { money } from './checkout-api.js'
import { paymentMethodLabel, paymentStatusLabel } from './payment-labels.js'

export default function PaymentSummary({ payment }) {
  if (!payment) return <p>Payment details unavailable.</p>
  return (
    <dl className="mh-order-costs">
      <div><dt>Payment method</dt><dd>{paymentMethodLabel(payment.method)}</dd></div>
      <div><dt>Payment status</dt><dd>{paymentStatusLabel(payment.status)}</dd></div>
      {payment.amount && <div><dt>Payment amount</dt><dd>{money(payment.amount, payment.currency)}</dd></div>}
    </dl>
  )
}
