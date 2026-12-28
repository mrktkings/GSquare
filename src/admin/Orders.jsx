import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { SearchIcon } from '../components/Icons.jsx'
import { thumb } from '../components/Photo.jsx'
import { orderCode } from '../data/orders.js'
import useLoad from '../hooks/useLoad.js'
import { backend, run } from '../lib/backend.js'
import { formatDateTime, plural, usd } from '../lib/format.js'
import { Head, LoadError, Loading, Status, Tabs, useLive, useSearch } from './ui.jsx'

const VIEWS = [
  { id: 'paid', label: 'To ship', statuses: ['paid'], none: 'Nothing to ship. New orders appear here once they’re paid.' },
  { id: 'shipped', label: 'Shipped', statuses: ['shipped'], none: 'Nothing on its way right now.' },
  { id: 'delivered', label: 'Delivered', statuses: ['delivered'], none: 'Nothing here yet.' },
  { id: 'all', label: 'All', statuses: ['paid', 'shipped', 'delivered', 'cancelled', 'refunded'], none: 'No orders yet.' },
  { id: 'closed', label: 'Cancelled', statuses: ['cancelled', 'refunded'], none: 'No cancelled or refunded orders.' },
  { id: 'pending', label: 'Not paid', statuses: ['pending'], none: 'No unpaid checkouts.' },
]
const PAGE = 50

export default function Orders() {
  const [params, setParams] = useSearchParams()
  const view = VIEWS.find((v) => v.id === params.get('status')) || VIEWS[0]
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const q = useSearch(search)

  const { data, loading, error, reload } = useLoad(() => {
    let query = backend
      .from('orders')
      .select('id, number, status, total, created_at, email, address, email_error, items:order_items(id, title, image, qty)')
      .order('created_at', { ascending: false })
      .limit(limit + 1)
    // A search looks across every status, so an order is found wherever it is.
    const number = /^(?:gsq[- ]?)?(\d{1,12})$/i.exec(q)?.[1]
    if (number) query = query.or(`number.eq.${number},address->>phone.ilike.*${number}*`)
    else if (q) query = query.or(`email.ilike.*${q}*,address->>name.ilike.*${q}*`)
    else query = query.in('status', view.statuses)
    return run(query)
  }, [view.id, q, limit])
  useLive(reload)

  const rows = data?.slice(0, limit) || []
  return (
    <>
      <Head title="Orders" note={view.id === 'pending' && !q ? 'Checkouts that were never paid. Don’t send anything for these.' : null}>
        <label className="find">
          <SearchIcon size={19} />
          <span className="sr-only">Search orders</span>
          <input type="search" placeholder="Number, name, email or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </Head>
      <Tabs
        label="Orders to show"
        options={VIEWS}
        value={q ? null : view.id}
        onChange={(id) => {
          setSearch('')
          setLimit(PAGE)
          setParams(id === 'paid' ? {} : { status: id })
        }}
      />
      {error && <LoadError onRetry={reload} />}
      {!data ? (
        !error && <Loading />
      ) : rows.length === 0 ? (
        <p className="panel soft">{q ? 'No orders match that search.' : view.none}</p>
      ) : (
        <ul className="rows panel panel--list" aria-busy={loading}>
          {rows.map((o) => {
            const pieces = o.items.reduce((n, i) => n + i.qty, 0)
            return (
              <li key={o.id}>
                <Link to={`/admin/orders/${o.id}`} className="row row--full">
                  <span className="row__pics">
                    {o.items.slice(0, 3).map((i) => (
                      <img key={i.id} src={thumb(i.image)} alt="" width="48" height="48" />
                    ))}
                  </span>
                  <span className="row__main">
                    <strong>{o.address?.name || o.email}</strong>
                    <small>
                      {orderCode(o.number)}, {formatDateTime(o.created_at)}
                    </small>
                  </span>
                  <span className="row__what">
                    {o.items[0]?.title}
                    {o.items.length > 1 && ` and ${o.items.length - 1} more`}
                    <small>
                      {plural(pieces, 'piece')} to {o.address?.city}, {o.address?.state}
                    </small>
                  </span>
                  <span className="row__status">
                    <Status status={o.status} />
                    {o.email_error && <small className="problem">Email not sent</small>}
                  </span>
                  <span className="row__money">{usd(o.total)}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {data?.length > limit && (
        <button type="button" className="btn btn--line" onClick={() => setLimit(limit + PAGE)}>
          Show more
        </button>
      )}
    </>
  )
}
