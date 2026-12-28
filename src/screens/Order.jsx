import { Link, useParams } from 'react-router'
import { ExternalIcon } from '../components/Icons.jsx'
import { thumb } from '../components/Photo.jsx'
import { customerLabel, orderCode, STATUSES } from '../data/orders.js'
import useLoad from '../hooks/useLoad.js'
import usePageTitle from '../hooks/usePageTitle.js'
import { rpc } from '../lib/api.js'
import { addressLines, formatDate, usd } from '../lib/format.js'
import NotFound from './NotFound.jsx'

const STEPS = ['paid', 'shipped', 'delivered']
const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export default function Order() {
  const { id } = useParams()
  const { data: order, error, loading, reload } = useLoad(() => (UUID.test(id) ? rpc('order_page', { p_id: id }) : Promise.resolve(null)), [id])
  usePageTitle(order ? `Order ${orderCode(order.number)}` : 'Order')

  if (error && !order) {
    return (
      <div className="wrap note-page">
        <h1>Your order didn’t load</h1>
        <p>Check your connection and try again.</p>
        <button type="button" className="btn" onClick={reload}>
          Try again
        </button>
      </div>
    )
  }
  if (loading && !order) return <div className="page-wait" />
  if (!order) return <NotFound />

  const step = STEPS.indexOf(order.status)
  const first = order.address.name.split(' ')[0]
  return (
    <div className="wrap order">
      <div className="page-head">
        <h1>{order.status === 'paid' ? `Thank you, ${first}` : `Order ${orderCode(order.number)}`}</h1>
        <p>
          {STATUSES[order.status].says}
          {order.status === 'pending' && ' If you’ve just paid, this page updates within a few minutes.'}
        </p>
        <p className="soft">
          Order {orderCode(order.number)}, {formatDate(order.paid_at ?? order.created_at)}
        </p>
      </div>

      {step >= 0 && (
        <ol className="progress" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s} className={i <= step ? 'is-done' : ''} aria-current={i === step ? 'step' : undefined}>
              {customerLabel(s)}
            </li>
          ))}
        </ol>
      )}

      {(order.tracking || order.expected_delivery) && (
        <div className="order__tracking">
          {order.expected_delivery && order.status !== 'delivered' && (
            <p>
              Expected by <strong>{formatDate(order.expected_delivery)}</strong>
            </p>
          )}
          {order.tracking && (
            <p>
              {order.carrier && order.carrier !== 'Other' ? `${order.carrier} ` : ''}tracking number <strong>{order.tracking}</strong>
            </p>
          )}
          {order.tracking_url && (
            <a href={order.tracking_url} target="_blank" rel="noreferrer" className="btn">
              Track the delivery <ExternalIcon size={18} />
            </a>
          )}
        </div>
      )}

      <div className="order__cols">
        <section>
          <h2>What you ordered</h2>
          <ul className="lines">
            {order.items.map((i) => (
              <li key={i.id} className="line">
                <span className="line__photo">{i.image && <img src={thumb(i.image)} alt="" width="96" height="96" />}</span>
                <div className="line__text">
                  <span>{i.title}</span>
                  {i.option && <span className="soft">{i.option}</span>}
                  <span className="soft">Quantity {i.qty}</span>
                </div>
                <span className="line__price">{usd(i.price * i.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="sums">
            <div>
              <dt>Subtotal</dt>
              <dd>{usd(order.subtotal)}</dd>
            </div>
            {order.discount > 0 && (
              <div>
                <dt>Code {order.promo_code}</dt>
                <dd>−{usd(order.discount)}</dd>
              </div>
            )}
            <div>
              <dt>Shipping</dt>
              <dd>{order.shipping ? usd(order.shipping) : 'Free'}</dd>
            </div>
            <div className="sums__total">
              <dt>Total</dt>
              <dd>{usd(order.total)}</dd>
            </div>
          </dl>
        </section>
        <section>
          <h2>Delivering to</h2>
          <address>
            {addressLines(order.address).map((l) => (
              <span key={l}>{l}</span>
            ))}
          </address>
          <p className="soft">
            This page is private to you: anyone with its address can see your order. Something wrong? <Link to="/contact">Contact us</Link> soon, before it ships.
          </p>
        </section>
      </div>
    </div>
  )
}
