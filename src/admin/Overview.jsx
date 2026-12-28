import { Link, useSearchParams } from 'react-router'
import { thumb } from '../components/Photo.jsx'
import { orderCode } from '../data/orders.js'
import useLoad from '../hooks/useLoad.js'
import { backend, run } from '../lib/backend.js'
import { formatDateTime, plural, usd } from '../lib/format.js'
import SalesChart from './SalesChart.jsx'
import { Head, LoadError, Loading, Panel, Status, Tabs, useLive } from './ui.jsx'

const RANGES = [
  { id: '7', label: '7 days' },
  { id: '30', label: '30 days' },
  { id: '90', label: '90 days' },
  { id: '365', label: '12 months' },
]

async function load(days) {
  const [board, recent, unpriced] = await Promise.all([
    run(backend.rpc('dashboard', { p_days: days })),
    run(backend.from('orders').select('id, number, status, total, created_at, address').neq('status', 'pending').order('created_at', { ascending: false }).limit(6)),
    backend.from('products').select('id', { count: 'exact', head: true }).is('price', null).eq('active', true),
  ])
  return { ...board, recent, unpriced: unpriced.count || 0, for: days }
}

// "12% more than the 30 days before", in words so it doesn't lean on color.
function Change({ now, before, days }) {
  if (!before) return <span className="soft">{now ? 'Nothing in the period before' : 'Nothing yet'}</span>
  const by = Math.round(((now - before) / before) * 100)
  return (
    <span className="soft">
      {by === 0 ? (
        'Same as'
      ) : (
        <>
          <strong className={by > 0 ? 'is-up' : 'is-down'}>
            {by > 0 ? '▲' : '▼'} {Math.abs(by)}%
          </strong>{' '}
          vs
        </>
      )}{' '}
      the {days === 365 ? '12 months' : `${days} days`} before
    </span>
  )
}

export default function Overview() {
  const [params, setParams] = useSearchParams()
  const range = RANGES.find((r) => r.id === params.get('days')) ?? RANGES[1]
  const { data, error, loading, reload } = useLoad(() => load(Number(range.id)), [range.id])
  useLive(reload)

  const sum = (key) => data.days.reduce((n, d) => n + d[key], 0)
  const sales = data && sum('sales')
  const orders = data && sum('orders')
  const most = data && Math.max(...data.top.map((t) => t.sales), 1)
  const todo = data && [
    [data.to_ship, `${plural(data.to_ship, 'order')} to ship`, '/admin/orders'],
    [data.unread, plural(data.unread, 'new message'), '/admin/messages'],
    [data.unpriced, `${plural(data.unpriced, 'product')} without a price`, '/admin/products?show=unpriced'],
    [data.low.length, `${plural(data.low.length, 'option')} low or sold out`, '#low'],
  ].filter(([n]) => n > 0)

  return (
    <>
      <Head title="Overview">
        <Tabs label="Period" options={RANGES} value={range.id} onChange={(id) => setParams(id === '30' ? {} : { days: id }, { replace: true })} />
      </Head>
      {error && <LoadError onRetry={reload} />}
      {!data ? (
        !error && <Loading />
      ) : (
        <div className={`board${loading && data.for !== Number(range.id) ? ' is-waiting' : ''}`}>
          <section className="todo" aria-label="To do">
            {todo.length ? (
              todo.map(([n, text, to]) =>
                to[0] === '#' ? (
                  <a key={to} href={to}>
                    {text}
                  </a>
                ) : (
                  <Link key={to} to={to}>
                    {text}
                  </Link>
                ),
              )
            ) : (
              <p>Nothing waiting. All orders are shipped and every message is read.</p>
            )}
          </section>

          <Panel className="board__sales">
            <dl className="figures">
              <div>
                <dt>Sales</dt>
                <dd>{usd(sales)}</dd>
                <Change now={sales} before={data.before.sales} days={data.for} />
              </div>
              <div>
                <dt>Orders</dt>
                <dd>{orders}</dd>
                <Change now={orders} before={data.before.orders} days={data.for} />
              </div>
              <div>
                <dt>Average order</dt>
                <dd>{orders ? usd(Math.round(sales / orders / 100) * 100) : '–'}</dd>
                <span className="soft">Paid orders, shipping included</span>
              </div>
            </dl>
            <SalesChart days={data.days} />
          </Panel>

          <Panel
            title="Latest orders"
            action={
              <Link to="/admin/orders?status=all" className="link">
                All orders
              </Link>
            }
          >
            {data.recent.length ? (
              <ul className="rows">
                {data.recent.map((o) => (
                  <li key={o.id}>
                    <Link to={`/admin/orders/${o.id}`} className="row row--order">
                      <span className="row__main">
                        <strong>{o.address?.name}</strong>
                        <small>
                          {orderCode(o.number)}, {formatDateTime(o.created_at)}
                        </small>
                      </span>
                      <Status status={o.status} />
                      <span className="row__money">{usd(o.total)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="soft">No orders yet. They appear here as soon as someone pays.</p>
            )}
          </Panel>

          <Panel title="Best sellers" note={`Last ${range.label}`}>
            {data.top.length ? (
              <ol className="best">
                {data.top.map((t) => (
                  <li key={t.product_id ?? t.title}>
                    <img src={thumb(t.image)} alt="" width="56" height="56" />
                    <div>
                      <span className="best__line">
                        <strong>{t.product_id ? <Link to={`/admin/products/${t.product_id}`}>{t.title}</Link> : t.title}</strong>
                        <span>{usd(t.sales)}</span>
                      </span>
                      <span className="best__bar" style={{ '--part': t.sales / most }} />
                      <small className="soft">{plural(t.qty, 'piece')} sold</small>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="soft">Nothing sold in this period.</p>
            )}
          </Panel>

          <Panel title="Low stock" note="Two or fewer left. Options with no stock count aren’t listed." className="board__low">
            <ul className="rows" id="low">
              {data.low.map((v) => (
                <li key={`${v.product_id}-${v.option}`}>
                  <Link to={`/admin/products/${v.product_id}`} className="row row--photo">
                    <img src={thumb(v.image)} alt="" width="48" height="48" />
                    <span className="row__main">
                      <strong>{v.title}</strong>
                      <small>{v.option}</small>
                    </span>
                    <span className={`status status--${v.stock ? 'warn' : 'bad'}`}>{v.stock ? `${v.stock} left` : 'Sold out'}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {!data.low.length && <p className="soft">Nothing is running low.</p>}
          </Panel>
        </div>
      )}
    </>
  )
}
