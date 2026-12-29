import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { SearchIcon } from '../components/Icons.jsx'
import useLoad from '../hooks/useLoad.js'
import { backend, run } from '../lib/backend.js'
import { formatDate, plural, usd } from '../lib/format.js'
import { Head, LoadError, Loading, Tabs } from './ui.jsx'

// Everyone who has paid for an order or logged in on the site, by email.
export const PEOPLE = [
  { id: 'customers', label: 'Customers' },
  { id: 'subscribers', label: 'Email list' },
]

export default function Customers() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const { data, error, reload } = useLoad(
    () =>
      Promise.all([
        run(backend.from('orders').select('email, status, total, created_at, address').in('status', ['paid', 'shipped', 'delivered', 'refunded']).order('created_at', { ascending: false }).limit(5000)),
        run(backend.from('customers').select('email, address, created_at, last_login_at').order('last_login_at', { ascending: false }).limit(5000)),
      ]).then(([orders, logins]) => ({ orders, logins })),
    [],
  )
  const people = useMemo(() => {
    const by = new Map()
    for (const o of data?.orders ?? []) {
      const c = by.get(o.email) ?? { email: o.email, name: o.address?.name, place: `${o.address?.city}, ${o.address?.state}`, phone: o.address?.phone, last: o.created_at, orders: 0, spent: 0 }
      c.orders++
      if (o.status !== 'refunded') c.spent += o.total
      by.set(o.email, c)
    }
    for (const l of data?.logins ?? []) {
      const known = by.get(l.email)
      if (known) known.login = true
      else by.set(l.email, { email: l.email, name: l.address?.name, place: l.address ? `${l.address.city}, ${l.address.state}` : '', phone: l.address?.phone ?? '', login: true, since: l.last_login_at, orders: 0, spent: 0 })
    }
    return [...by.values()]
  }, [data])
  const q = search.trim().toLowerCase()
  const shown = q ? people.filter((c) => `${c.name ?? ''} ${c.email} ${c.phone} ${c.place}`.toLowerCase().includes(q)) : people

  return (
    <>
      <Head title="Customers">
        <label className="find">
          <SearchIcon size={19} />
          <span className="sr-only">Search customers</span>
          <input type="search" placeholder="Name, email, phone or city" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </Head>
      <Tabs label="People" options={PEOPLE} value="customers" onChange={(id) => navigate(`/admin/${id}`)} />
      {error && <LoadError onRetry={reload} />}
      {!data ? (
        !error && <Loading />
      ) : shown.length ? (
        <ul className="rows panel panel--list">
          {shown.map((c) => (
            <li key={c.email}>
              <Link to={`/admin/customers/${encodeURIComponent(c.email)}`} className="row row--person">
                <span className="row__main">
                  <strong>{c.name || c.email}</strong>
                  <small>
                    {c.name ? c.email : 'Logged in, no order yet'}
                    {c.name && c.login && ' · has a login'}
                  </small>
                </span>
                <span className="row__what">
                  {c.place}
                  <small>{c.last ? `Last order ${formatDate(c.last)}` : `Last logged in ${formatDate(c.since)}`}</small>
                </span>
                <span className="row__status">{plural(c.orders, 'order')}</span>
                <span className="row__money">{usd(c.spent)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="panel soft">{q ? 'Nobody matches that search.' : 'Nobody has ordered or logged in yet.'}</p>
      )}
    </>
  )
}
