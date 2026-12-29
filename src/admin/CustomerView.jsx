import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { orderCode } from '../data/orders.js'
import useLoad from '../hooks/useLoad.js'
import { backend, run } from '../lib/backend.js'
import { addressLines, formatDate, formatDateTime, plural, telLink, usd } from '../lib/format.js'
import { Head, LoadError, Loading, Panel, Status } from './ui.jsx'

export default function CustomerView() {
  const { email } = useParams()
  const [problem, setProblem] = useState('')
  const { data, error, reload } = useLoad(async () => {
    const [orders, messages, logins] = await Promise.all([
      run(backend.from('orders').select('id, number, status, total, created_at, address, items:order_items(id, title, option, qty)').eq('email', email).neq('status', 'pending').order('created_at', { ascending: false })),
      run(backend.from('messages').select('id, topic, message, created_at').eq('email', email).order('created_at', { ascending: false })),
      run(backend.from('customers').select('id, address, created_at, last_login_at').eq('email', email)),
    ])
    return { orders, messages, login: logins[0] ?? null }
  }, [email])

  const removeLogin = async () => {
    if (!window.confirm('Delete this login, with the saved address and wishlist? Their orders stay. They can sign up again.')) return
    setProblem('')
    try {
      await run(backend.from('customers').delete().eq('id', data.login.id))
      reload()
    } catch (e) {
      console.error(e)
      setProblem('It wasn’t deleted. Please try again.')
    }
  }

  if (!data) return error ? <LoadError onRetry={reload} /> : <Loading />
  const { orders, messages, login } = data
  const address = orders[0]?.address ?? login?.address
  const spent = orders.filter((o) => ['paid', 'shipped', 'delivered'].includes(o.status)).reduce((n, o) => n + o.total, 0)

  return (
    <>
      <Head title={address?.name ?? email} note={orders.length ? `${plural(orders.length, 'order')}, ${usd(spent)} in all, customer since ${formatDate(orders[orders.length - 1].created_at)}` : 'No orders yet'} back={{ to: '/admin/customers', label: 'Customers' }}>
        <a href={`mailto:${email}`} className="btn btn--line">
          Email them
        </a>
      </Head>
      <div className="split">
        <div className="split__main">
          <Panel title="Orders">
            {orders.length ? (
              <ul className="rows">
                {orders.map((o) => (
                  <li key={o.id}>
                    <Link to={`/admin/orders/${o.id}`} className="row row--order">
                      <span className="row__main">
                        <strong>{orderCode(o.number)}</strong>
                        <small>
                          {formatDate(o.created_at)}, {o.items.map((i) => `${i.qty > 1 ? `${i.qty} × ` : ''}${i.title}${i.option ? ` in ${i.option}` : ''}`).join(', ')}
                        </small>
                      </span>
                      <Status status={o.status} />
                      <span className="row__money">{usd(o.total)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="soft">No paid orders with this email.</p>
            )}
          </Panel>
          {messages.length > 0 && (
            <Panel title="Messages">
              <ul className="rows">
                {messages.map((m) => (
                  <li key={m.id}>
                    <Link to={`/admin/messages/${m.id}`} className="row">
                      <span className="row__main">
                        <span className="one-line">{m.message}</span>
                        <small>{formatDateTime(m.created_at)}</small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
        <div className="split__side">
          <Panel title="Contact">
            <ul className="contacts">
              <li>
                <a href={`mailto:${email}`}>{email}</a>
              </li>
              {address?.phone && (
                <li>
                  <a href={telLink(address.phone)}>{address.phone}</a>
                </li>
              )}
            </ul>
            {address && (
              <address>
                {addressLines(address)
                  .slice(1, -1)
                  .map((l) => (
                    <span key={l}>{l}</span>
                  ))}
              </address>
            )}
          </Panel>
          {login && (
            <Panel title="Login">
              <p>
                Has a login since {formatDate(login.created_at)}. Last used {formatDate(login.last_login_at)}.
              </p>
              <button type="button" className="link" onClick={removeLogin}>
                Delete their login
              </button>
              {problem && (
                <p className="problem" role="alert">
                  {problem}
                </p>
              )}
            </Panel>
          )}
        </div>
      </div>
    </>
  )
}
