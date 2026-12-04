import CheckoutPage from './CheckoutPage.jsx'
import OrderConfirmation from './OrderConfirmation.jsx'
import { checkoutApi, developmentCheckout } from './checkout-api.js'

const confirmationSlot = 'markethub.checkout.confirmation'
const checkoutContext = developmentCheckout(window.location.search)
const api = checkoutContext ? checkoutApi(checkoutContext) : null

function orderPlaced(order) {
  sessionStorage.setItem(confirmationSlot, JSON.stringify(order))
  window.location.assign('/order-confirmation')
}

export default function DevelopmentCheckout() {
  if (window.location.pathname === '/order-confirmation') {
    let order = null
    try {
      order = JSON.parse(sessionStorage.getItem(confirmationSlot))
    } catch {
      // An expired or invalid local confirmation can be reopened from order history.
    }
    return <OrderConfirmation order={order} />
  }
  return api
    ? <CheckoutPage api={api} contextKey={checkoutContext} onPlaced={orderPlaced} quotePath="/" />
    : <main className="mh-order-page"><h1>Checkout</h1><p>The development checkout needs a store, customer and fixture cart.</p></main>
}
