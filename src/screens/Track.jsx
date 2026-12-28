import { Link } from 'react-router'
import { orderCode } from '../data/orders.js'
import usePageTitle from '../hooks/usePageTitle.js'
import { formatDate, usd } from '../lib/format.js'
import { savedOrders } from '../store/StoreContext.jsx'

export default function Track() {
  usePageTitle('Track an order')
  const orders = savedOrders()
  return (
    <div className="wrap track">
      <div className="page-head">
        <h1>Track an order</h1>
        <p>Your confirmation email has a “View your order” button. It opens a page with the status and tracking number.</p>
      </div>
      {orders.length > 0 && (
        <section>
          <h2>Ordered in this browser</h2>
          <ul className="track__list">
            {orders.map((o) => (
              <li key={o.id}>
                <Link to={`/orders/${o.id}`}>
                  <strong>{orderCode(o.number)}</strong>
                  <span>{formatDate(o.date)}</span>
                  <span>{usd(o.total)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p>
        Can’t find the email? Look in your spam folder, or <Link to="/contact">write to us</Link> with the name and email you ordered with.
      </p>
    </div>
  )
}
