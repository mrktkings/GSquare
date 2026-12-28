import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { BackIcon, MailIcon, PhoneIcon, TrashIcon } from '../components/Icons.jsx'
import useLoad from '../hooks/useLoad.js'
import { backend, run, signedIn } from '../lib/backend.js'
import { formatDateTime, telLink } from '../lib/format.js'
import { Confirm, Head, LoadError, Loading, recount, Tabs, useLive, useToast } from './ui.jsx'

const TOPICS = [
  { id: 'all', label: 'All' },
  { id: 'quote', label: 'Quotes', one: 'Quote' },
  { id: 'project', label: 'Projects', one: 'Project' },
  { id: 'order', label: 'Orders', one: 'About an order' },
  { id: 'general', label: 'Questions', one: 'Question' },
]
const topicOf = (id) => TOPICS.find((t) => t.id === id)?.one

// Everything sent from the shop: the contact form, price requests, and custom projects.
export default function Messages() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const topic = TOPICS.find((t) => t.id === params.get('about')) ?? TOPICS[0]
  const [toast, say] = useToast()
  const { data, error, reload } = useLoad(() => run(backend.from('messages').select('*').order('created_at', { ascending: false }).limit(500)), [])
  useLive(reload)

  const list = (data ?? []).filter((m) => topic.id === 'all' || m.topic === topic.id)
  const open = data?.find((m) => m.id === id)
  const query = params.size ? `?${params}` : ''

  const refresh = () => {
    reload()
    recount()
  }

  // Opening one marks it as read.
  const isNew = open && !open.read
  useEffect(() => {
    if (isNew) run(backend.from('messages').update({ read: true }).eq('id', id)).then(() => {
      reload()
      recount()
    }, console.error)
  }, [isNew, id, reload])

  return (
    <div className={`inbox${open ? ' has-open' : ''}`}>
      <Head title="Messages" />
      <Tabs label="Messages about" options={TOPICS.map((t) => ({ ...t, count: data?.filter((m) => !m.read && (t.id === 'all' || m.topic === t.id)).length || null }))} value={topic.id} onChange={(about) => { navigate({ pathname: '/admin/messages', search: about === 'all' ? '' : `?about=${about}` }) }} />
      {error && <LoadError onRetry={reload} />}
      {!data ? (
        !error && <Loading />
      ) : !list.length && !open ? (
        <p className="panel soft">No messages here yet.</p>
      ) : (
        <div className="inbox__panes">
          <ul className="inbox__list panel panel--list">
            {list.map((m) => (
              <li key={m.id}>
                <Link to={`/admin/messages/${m.id}${query}`} className={`mail${m.read ? '' : ' is-new'}`} aria-current={m.id === id || undefined}>
                  <span className="mail__top">
                    <strong>{m.name}</strong>
                    <small>{formatDateTime(m.created_at)}</small>
                  </span>
                  <span className="mail__text">{m.message}</span>
                  <small>
                    {topicOf(m.topic)}
                    {m.photos.length > 0 && `, ${m.photos.length} photo${m.photos.length > 1 ? 's' : ''}`}
                    {!m.read && <span className="sr-only">, not read yet</span>}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
          {open ? (
            <Message
              key={open.id}
              m={open}
              back={`/admin/messages${query}`}
              onUnread={async () => {
                await run(backend.from('messages').update({ read: false }).eq('id', id))
                navigate(`/admin/messages${query}`)
                refresh()
              }}
              onDelete={async () => {
                await run(backend.from('messages').delete().eq('id', id))
                navigate(`/admin/messages${query}`)
                say('Message deleted')
                refresh()
              }}
            />
          ) : (
            <div className="panel inbox__none">
              <p className="soft">Pick a message to read it.</p>
            </div>
          )}
        </div>
      )}
      {toast}
    </div>
  )
}

function Message({ m, back, onUnread, onDelete }) {
  const [asking, setAsking] = useState(false)
  const first = m.name.split(' ')[0]
  const subject = { quote: 'Your price request', project: 'Your lighting project', order: 'Your order' }[m.topic] ?? 'Your message'
  const reply = `mailto:${m.email}?subject=${encodeURIComponent(`${subject}: G Square Home Decor`)}&body=${encodeURIComponent(`Hi ${first},\n\n\n\n> ${m.message.slice(0, 900).replace(/\n/g, '\n> ')}`)}`
  return (
    <article className="panel letter">
      <Link to={back} className="aback letter__back">
        <BackIcon size={18} /> Messages
      </Link>
      <header>
        <div>
          <h2>{m.name}</h2>
          <p className="soft">
            {topicOf(m.topic)}, {formatDateTime(m.created_at)}
          </p>
        </div>
        <button type="button" className="icon-btn" aria-label="Delete this message" onClick={() => setAsking(true)}>
          <TrashIcon size={21} />
        </button>
      </header>
      <ul className="contacts">
        <li>
          <MailIcon size={19} /> <a href={`mailto:${m.email}`}>{m.email}</a>
        </li>
        {m.phone && (
          <li>
            <PhoneIcon size={19} /> <a href={telLink(m.phone)}>{m.phone}</a>
          </li>
        )}
      </ul>
      <p className="letter__text">{m.message}</p>
      {m.details.length > 0 && (
        <dl className="specs">
          {m.details.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {m.photos.length > 0 && (
        <ul className="letter__photos">
          {m.photos.map((path, i) => (
            <li key={path}>
              <CustomerPhoto path={path} n={i + 1} />
            </li>
          ))}
        </ul>
      )}
      <div className="buttons">
        <a href={reply} className="btn">
          Reply by email
        </a>
        <Link to={`/admin/customers/${encodeURIComponent(m.email)}`} className="btn btn--line">
          Their orders
        </Link>
        <button type="button" className="link" onClick={onUnread}>
          Mark as unread
        </button>
      </div>
      {asking && (
        <Confirm title="Delete this message?" action="Delete it" onClose={() => setAsking(false)} onConfirm={onDelete}>
          <p>The message from {m.name} and any photos sent with it will be gone from here. This can’t be undone.</p>
        </Confirm>
      )}
    </article>
  )
}

// Customers' photos are private, so they're fetched with proof of who's signed in.
function CustomerPhoto({ path, n }) {
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    let made
    signedIn()
      .then((headers) => fetch(`/api/projects/${path}`, { headers }))
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(`Photo answered ${res.status}`))))
      .then(
        (blob) => live && setUrl((made = URL.createObjectURL(blob))),
        (err) => {
          console.error(err)
          if (live) setFailed(true)
        },
      )
    return () => {
      live = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [path])
  if (failed) return <span className="photo-none">Photo {n} didn’t load</span>
  if (!url) return <span className="photo-none">Loading…</span>
  return (
    <a href={url} target="_blank" rel="noreferrer">
      <img src={url} alt={`Customer’s photo ${n}`} />
    </a>
  )
}
