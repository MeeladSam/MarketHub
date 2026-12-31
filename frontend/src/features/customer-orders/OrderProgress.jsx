import { orderProgress } from './order-progress.js'
import { orderLabel } from '../../components/orders/order-display.js'
import './orders.css'

export default function OrderProgress({ order }) {
  return (
    <section aria-labelledby="order-progress-title">
      <h3 id="order-progress-title">Order progress</h3>
      <ol className="order-progress">
        {orderProgress(order).map(({ status, current, complete }) => (
          <li key={status} aria-current={current ? 'step' : undefined} data-complete={complete}>{orderLabel(status)}</li>
        ))}
      </ol>
    </section>
  )
}
