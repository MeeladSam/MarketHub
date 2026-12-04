import { money } from './checkout-api.js'
import PaymentSummary from './PaymentSummary.jsx'
import './checkout.css'

export default function OrderConfirmation({ order, onHistory, historyPath = '/customer-orders' }) {
  return (
    <main className="mh-order-page">
      <h1>{order ? 'Order received' : 'Order confirmation'}</h1>
      {order ? (
        <section className="mh-order-panel">
          <p>Order {order.orderNumber}</p>
          <p>Order status: {order.status}</p>
          <PaymentSummary payment={order.payment} />
          {order.cartCleanup === 'pending' && <p role="status">Your order is saved. The cart could not be updated yet.</p>}
          <ul className="mh-order-lines">
            {order.items.map((item) => (
              <li key={item.productId}>
                <span>{item.title || 'Product ' + item.productId} × {item.quantity}</span>
                <span>{money(item.lineTotal, order.currency)}</span>
              </li>
            ))}
          </ul>
          <dl className="mh-order-costs">
            <div><dt>Total ({order.currency})</dt><dd>{money(order.total, order.currency)}</dd></div>
          </dl>
        </section>
      ) : <p>Open your order history to view your placed orders.</p>}
      {onHistory ? <button type="button" onClick={onHistory}>View customer orders</button> : <a href={historyPath}>View customer orders</a>}
    </main>
  )
}
