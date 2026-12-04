import { StatusBadge } from '../../components/orders/OrderUi.jsx'
import { orderMoney, orderPaymentMethod } from '../../components/orders/order-display.js'

export default function PaymentSummary({ payment }) {
  return (
    <dl className="mh-order-meta">
      <div><dt>Payment method</dt><dd>{orderPaymentMethod(payment?.method)}</dd></div>
      <div><dt>Payment status</dt><dd><StatusBadge status={payment?.status} /></dd></div>
      {payment?.amount && <div><dt>Payment amount</dt><dd>{orderMoney(payment.amount, payment.currency)}</dd></div>}
    </dl>
  )
}
