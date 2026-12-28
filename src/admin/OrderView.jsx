import { useState } from 'react'
import { Link, useParams } from 'react-router'
import Field from '../components/Field.jsx'
import { ExternalIcon } from '../components/Icons.jsx'
import { thumb } from '../components/Photo.jsx'
import { CARRIERS } from '../data/catalog.js'
import { orderCode, STATUSES } from '../data/orders.js'
import useLoad from '../hooks/useLoad.js'
import { backend, run, sendAsAdmin } from '../lib/backend.js'
import { addressLines, formatDate, formatDateTime, telLink, usd } from '../lib/format.js'
import { shopChanged } from './shopChanged.js'
import { Dialog, Head, LoadError, Loading, Panel, recount, Status, Switch, useToast } from './ui.jsx'

const SELECT = '*, items:order_items(id, product_id, variant_id, title, option, image, price, qty)'

export default function OrderView() {
  const { id } = useParams()
  const { data: order, error, reload } = useLoad(async () => run(backend.from('orders').select(SELECT).eq('id', id).single()), [id])
  const [toast, say] = useToast()
  const [closing, setClosing] = useState(false)
  const [editing, setEditing] = useState(false)

  if (!order) return error ? <LoadError onRetry={reload} /> : <Loading />

  const save = async (change, message) => {
    await run(backend.from('orders').update(change).eq('id', id))
    say(message)
    reload()
    recount()
  }
  const email = async (kind) => {
    try {
      await sendAsAdmin('order-email', { orderId: id, kind })
      say('Email sent')
    } catch (err) {
      say(err.message)
    }
    reload()
  }
  const open = ['paid', 'shipped', 'delivered'].includes(order.status)

  return (
    <>
      <p className="slip">G Square Home Decor</p>
      <Head title={orderCode(order.number)} note={`${formatDateTime(order.paid_at ?? order.created_at)}`} back={{ to: '/admin/orders', label: 'Orders' }}>
        <Status status={order.status} />
        <button type="button" className="btn btn--line" onClick={() => window.print()}>
          Print packing slip
        </button>
      </Head>

      <div className="split">
        <div className="split__main">
          {order.status === 'pending' && (
            <Panel title="Not paid yet" className="no-print">
              <p>This turns into a paid order by itself once the payment comes through. If it never does, the customer left without paying. Don’t send anything.</p>
            </Panel>
          )}
          {(order.status === 'paid' || editing) && (
            <Ship
              key={order.status}
              order={order}
              onSave={async (change, tell) => {
                await save(change, order.status === 'paid' ? 'Marked as shipped' : 'Tracking saved')
                setEditing(false)
                if (tell) await email('shipped')
              }}
              onCancel={editing ? () => setEditing(false) : null}
            />
          )}
          {!editing && (order.status === 'shipped' || order.status === 'delivered') && (
            <Panel title={order.status === 'shipped' ? 'On its way' : 'Delivered'} className="no-print">
              <dl className="specs">
                <div>
                  <dt>Carrier</dt>
                  <dd>{order.carrier || 'Not set'}</dd>
                </div>
                <div>
                  <dt>Tracking</dt>
                  <dd>
                    {order.tracking_url ? (
                      <a href={order.tracking_url} target="_blank" rel="noreferrer">
                        {order.tracking} <ExternalIcon size={16} />
                      </a>
                    ) : (
                      order.tracking || 'Not set'
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Expected</dt>
                  <dd>{formatDate(order.expected_delivery) || 'Not set'}</dd>
                </div>
              </dl>
              <div className="buttons">
                {order.status === 'shipped' && (
                  <button type="button" className="btn" onClick={() => save({ status: 'delivered' }, 'Marked as delivered')}>
                    Mark as delivered
                  </button>
                )}
                <button type="button" className="btn btn--line" onClick={() => setEditing(true)}>
                  Edit tracking
                </button>
              </div>
            </Panel>
          )}

          <Panel title="Items">
            <ul className="lines">
              {order.items.map((i) => (
                <li key={i.id} className="line">
                  <span className="line__photo">{i.image && <img src={thumb(i.image)} alt="" width="96" height="96" />}</span>
                  <div className="line__text">
                    <span>{i.product_id ? <Link to={`/admin/products/${i.product_id}`}>{i.title}</Link> : i.title}</span>
                    {i.option && <span className="soft">{i.option}</span>}
                    <span className="soft">
                      <span className="no-print">
                        {i.qty} × {usd(i.price)}
                      </span>
                      <span className="on-paper">Quantity: {i.qty}</span>
                    </span>
                  </div>
                  <span className="line__price">{usd(i.price * i.qty)}</span>
                </li>
              ))}
            </ul>
            <dl className="sums no-print">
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
          </Panel>
        </div>

        <div className="split__side">
          <Panel title="Customer">
            <address>
              {addressLines(order.address).slice(0, -1).map((l) => (
                <span key={l}>{l}</span>
              ))}
            </address>
            <ul className="contacts no-print">
              <li>
                <a href={`mailto:${order.email}?subject=${encodeURIComponent(`Your G Square order ${orderCode(order.number)}`)}`}>{order.email}</a>
              </li>
              {order.address.phone && (
                <li>
                  <a href={telLink(order.address.phone)}>{order.address.phone}</a>
                </li>
              )}
              <li>
                <Link to={`/admin/customers/${encodeURIComponent(order.email)}`}>All their orders</Link>
              </li>
              <li>
                <a href={`/orders/${order.id}`} target="_blank" rel="noreferrer">
                  See the page they see
                </a>
              </li>
            </ul>
          </Panel>

          {open && (
            <Panel title="Emails" className="no-print">
              <ul className="mails">
                {[
                  ['confirmed', 'Order confirmed'],
                  ['shipped', 'Shipped, with tracking'],
                ]
                  .filter(([kind]) => kind === 'confirmed' || order.status !== 'paid')
                  .map(([kind, label]) => {
                    const sent = order.emails_sent.includes(kind)
                    return (
                      <li key={kind}>
                        <span>
                          {label}
                          <small className="soft">{sent ? 'Sent' : 'Not sent'}</small>
                        </span>
                        <button type="button" className="link" onClick={() => email(kind)}>
                          {sent ? 'Send again' : 'Send'}
                        </button>
                      </li>
                    )
                  })}
              </ul>
              {order.email_error && <p className="problem">The last email didn’t go: {order.email_error}</p>}
            </Panel>
          )}

          <Note order={order} onSave={(note) => save({ note: note || null }, 'Note saved')} />

          {order.razorpay_payment_id && (
            <Panel title="Payment" className="no-print">
              <p>
                Paid {usd(order.total)} by Razorpay, {formatDateTime(order.paid_at)}
              </p>
              <p className="soft amono">{order.razorpay_payment_id}</p>
            </Panel>
          )}
          {open && (
            <button type="button" className="link link--bad no-print" onClick={() => setClosing(true)}>
              Cancel or refund this order
            </button>
          )}
        </div>
      </div>

      {closing && <Close order={order} onClose={() => setClosing(false)} onSave={save} />}
      {toast}
    </>
  )
}

function Ship({ order, onSave, onCancel }) {
  const [carrier, setCarrier] = useState(order.carrier || 'UPS')
  const [tracking, setTracking] = useState(order.tracking || '')
  const [url, setUrl] = useState(order.carrier === 'Other' ? order.tracking_url || '' : '')
  const [expected, setExpected] = useState(order.expected_delivery || '')
  const [tell, setTell] = useState(order.status === 'paid')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const link = CARRIERS.find((c) => c.id === carrier)?.link

  const submit = async (e) => {
    e.preventDefault()
    const number = tracking.trim().replace(/\s+/g, '')
    if (tell && !number) return setProblem('Add the tracking number, or switch the email off.')
    if (!link && url && !/^https:\/\//.test(url.trim())) return setProblem('The tracking link must start with https://')
    setBusy(true)
    setProblem('')
    try {
      await onSave(
        {
          ...(order.status === 'paid' && { status: 'shipped' }),
          carrier,
          tracking: number || null,
          tracking_url: number && link ? link(encodeURIComponent(number)) : url.trim() || null,
          expected_delivery: expected || null,
        },
        tell,
      )
    } catch (err) {
      console.error(err)
      setProblem('That didn’t save. Please try again.')
      setBusy(false)
    }
  }

  return (
    <Panel title={order.status === 'paid' ? 'Ship this order' : 'Edit tracking'} className="no-print panel--lit">
      <form className="form" onSubmit={submit}>
        <div className="pairs">
          <Field label="Carrier" as="select" value={carrier} onChange={(e) => setCarrier(e.target.value)}>
            {CARRIERS.map((c) => (
              <option key={c.id}>{c.id}</option>
            ))}
          </Field>
          <Field label="Tracking number" value={tracking} onChange={(e) => setTracking(e.target.value)} autoComplete="off" maxLength={60} />
          {!link && <Field label="Tracking link" type="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} optional />}
          <Field label="Expected delivery" type="date" value={expected} onChange={(e) => setExpected(e.target.value)} optional />
        </div>
        <Switch checked={tell} onChange={setTell} label={`Email the tracking to ${order.email}`} />
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <div className="buttons">
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Saving…' : order.status === 'paid' ? 'Mark as shipped' : 'Save tracking'}
          </button>
          {onCancel && (
            <button type="button" className="btn btn--line" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </Panel>
  )
}

function Note({ order, onSave }) {
  const [text, setText] = useState(order.note || '')
  const changed = text.trim() !== (order.note || '')
  return (
    <Panel title="Private note" className="no-print">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          onSave(text.trim())
        }}
      >
        <Field label="Only the shop’s team sees this" as="textarea" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
        {changed && (
          <button type="submit" className="btn btn--line">
            Save note
          </button>
        )}
      </form>
    </Panel>
  )
}

function Close({ order, onClose, onSave }) {
  const [status, setStatus] = useState('refunded')
  const [restock, setRestock] = useState(order.status === 'paid')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await onSave({ status }, `Marked as ${STATUSES[status].label.toLowerCase()}`)
      if (restock) {
        const ids = order.items.map((i) => i.variant_id).filter(Boolean)
        const counted = ids.length ? await run(backend.from('product_variants').select('id, stock').in('id', ids).not('stock', 'is', null)) : []
        for (const v of counted) {
          const qty = order.items.filter((i) => i.variant_id === v.id).reduce((n, i) => n + i.qty, 0)
          await run(backend.from('product_variants').update({ stock: v.stock + qty }).eq('id', v.id))
        }
        if (counted.length) shopChanged()
      }
      onClose()
    } catch (err) {
      console.error(err)
      setProblem('That didn’t save. Please try again.')
      setBusy(false)
    }
  }

  return (
    <Dialog title={`Close ${orderCode(order.number)}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <fieldset className="choices">
          <legend className="sr-only">What happened</legend>
          <label>
            <input type="radio" name="status" checked={status === 'refunded'} onChange={() => setStatus('refunded')} />
            <span>
              Refunded
              <small>You gave the money back.</small>
            </span>
          </label>
          <label>
            <input type="radio" name="status" checked={status === 'cancelled'} onChange={() => setStatus('cancelled')} />
            <span>
              Cancelled
              <small>It won’t be sent, and the refund isn’t done yet.</small>
            </span>
          </label>
        </fieldset>
        <Switch checked={restock} onChange={setRestock} label="Put the pieces back in stock" />
        <p className="notice">
          This only changes the order here. To return the {usd(order.total)}, open Razorpay, find payment <span className="amono">{order.razorpay_payment_id}</span> and press Refund.
        </p>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <div className="buttons">
          <button type="button" className="btn btn--line" onClick={onClose}>
            Keep the order
          </button>
          <button type="submit" className="btn btn--bad" disabled={busy}>
            Mark as {STATUSES[status].label.toLowerCase()}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
