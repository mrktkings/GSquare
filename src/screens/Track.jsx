import { Link } from 'react-router'
import { orderCode } from '../data/orders.js'
import usePageTitle from '../hooks/usePageTitle.js'
import { formatDate, usd } from '../lib/format.js'
import { useAccount } from '../store/AccountContext.jsx'
import { savedOrders } from '../store/StoreContext.jsx'

export default function Track() {
  usePageTitle('Track an order')
  const orders = savedOrders()
  const { customer } = useAccount()
  return (
    <div className="wrap track">
      <div className="page-head">
        <h1>Track an order</h1>
        <p>Log in with the email you ordered with, or open the link in your confirmation email.</p>
      </div>
      <Link to="/account" className="btn">
        {customer ? 'See your orders' : 'Log in to see your orders'}
      </Link>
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
        Can’t find it? Check spam, or <Link to="/contact">write to us</Link>.
      </p>
    </div>
  )
}
