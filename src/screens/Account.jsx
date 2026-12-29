import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import AddressFields, { ADDRESS_CHECKS, EMPTY_ADDRESS } from '../components/AddressFields.jsx'
import Field, { focusProblem, isEmail } from '../components/Field.jsx'
import { BoxIcon, HeartIcon, SignOutIcon } from '../components/Icons.jsx'
import { thumb } from '../components/Photo.jsx'
import { customerLabel, orderCode } from '../data/orders.js'
import usePageTitle from '../hooks/usePageTitle.js'
import { addressLines, formatDate, plural, usd } from '../lib/format.js'
import { useAccount } from '../store/AccountContext.jsx'
import { useStore } from '../store/StoreContext.jsx'

export default function Account() {
  const { customer, checking, failed, reload } = useAccount()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = /^\/(?!\/)/.test(params.get('next') ?? '') ? params.get('next') : null
  usePageTitle(customer ? 'Your account' : 'Log in')

  // Sent here from the checkout: straight back once logged in.
  useEffect(() => {
    if (customer && next) navigate(next, { replace: true })
  }, [customer, next, navigate])

  if (failed) {
    return (
      <div className="wrap note-page">
        <h1>Your account didn’t load</h1>
        <p>Check your connection and try again.</p>
        <button type="button" className="btn" onClick={reload}>
          Try again
        </button>
      </div>
    )
  }
  if (checking || (customer && next)) return <div className="page-wait" />
  return customer ? <Home customer={customer} /> : <LogIn next={next} />
}

const CODE_KEY = 'g-square:login:v1'

// Phones often reload a page while its owner looks up the code in another app.
function waiting() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(CODE_KEY))
    return saved && Date.now() - saved.at < 15 * 60000 ? saved : null
  } catch {
    return null
  }
}

function LogIn({ next }) {
  const { sendCode, logIn } = useAccount()
  const { wishIds } = useStore()
  const [sent, setSent] = useState(waiting) // { id, email, at, pretendCode }
  const [email, setEmail] = useState(sent?.email ?? '')
  const [code, setCode] = useState('')
  const [problem, setProblem] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const form = useRef(null)

  const keep = (value) => {
    setSent(value)
    try {
      if (value) sessionStorage.setItem(CODE_KEY, JSON.stringify(value))
      else sessionStorage.removeItem(CODE_KEY)
    } catch {
      // Only a convenience.
    }
  }
  const fail = (message) => {
    setProblem(message)
    focusProblem(form.current)
  }

  const askForCode = async (e) => {
    e?.preventDefault()
    if (!isEmail(email)) return fail('Enter a valid email address.')
    setBusy(true)
    setProblem('')
    setAgain('')
    try {
      const address = email.trim().toLowerCase()
      const answer = await sendCode(address)
      if (sent) setAgain('A new code is on its way. Use the newest one.')
      setCode('')
      keep({ ...answer, email: address, at: Date.now() })
    } catch (err) {
      fail(err.message)
    } finally {
      setBusy(false)
    }
  }

  const enter = async (digits) => {
    if (digits.length !== 6) return fail('Enter the 6 digits from the email.')
    setBusy(true)
    setProblem('')
    try {
      await logIn({ id: sent.id, email: sent.email, code: digits, wishlist: wishIds })
      keep(null)
    } catch (err) {
      setBusy(false)
      fail(err.message)
    }
  }

  return (
    <div className="wrap login">
      <img src="/media/site/living-phone.webp" alt="" className="login__photo" width="780" height="1040" />
      <div className="login__card">
        {!sent ? (
          <form className="form" onSubmit={askForCode} noValidate ref={form}>
            <div>
              <h1>Log in or sign up</h1>
              <p className="soft">We’ll email you a code. No password.</p>
            </div>
            <Field label="Email" type="email" name="email" autoComplete="email" inputMode="email" value={email} problem={problem} onChange={(e) => { setEmail(e.target.value); setProblem('') }} />
            <button type="submit" className="btn btn--wide" disabled={busy}>
              {busy ? 'Sending the code…' : 'Email me a code'}
            </button>
            {next === '/checkout' && (
              <Link to="/checkout" className="link">
                Continue without logging in
              </Link>
            )}
          </form>
        ) : (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              enter(code)
            }}
            noValidate
            ref={form}
          >
            <div>
              <h1>Check your email</h1>
              <p className="soft">
                We sent a 6-digit code to <strong>{sent.email}</strong>. Check spam too.
              </p>
            </div>
            {sent.pretendCode && <p className="login__local">Your computer’s copy of the shop sends no email. The code is {sent.pretendCode}.</p>}
            <Field
              label="Code"
              name="code"
              className="login__code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              value={code}
              problem={problem}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 6)
                setCode(digits)
                setProblem('')
                if (digits.length === 6 && !busy) enter(digits)
              }}
            />
            <button type="submit" className="btn btn--wide" disabled={busy}>
              {busy ? 'One moment…' : 'Log in'}
            </button>
            <p className="soft" role="status">
              {again}
            </p>
            <div className="login__more">
              <button type="button" className="link" disabled={busy} onClick={askForCode}>
                Send a new code
              </button>
              <button type="button" className="link" disabled={busy} onClick={() => { keep(null); setCode(''); setProblem(''); setAgain('') }}>
                Use another email
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

function Home({ customer }) {
  const { logOut, reload } = useAccount()
  const { wishlist } = useStore()
  // An order may have been placed or shipped since.
  useEffect(() => {
    reload()
  }, [reload])
  const [problem, setProblem] = useState('')
  const first = customer.address?.name.split(' ')[0]
  const { orders } = customer
  return (
    <div className="wrap account">
      <div className="page-head">
        <h1>{first ? `Hello, ${first}` : 'Your account'}</h1>
        <p>{customer.email}</p>
      </div>
      <div className="account__cols">
        <section>
          <h2>Your orders</h2>
          {orders.length ? (
            <ul className="account__orders">
              {orders.map((o) => (
                <li key={o.id}>
                  <Link to={`/orders/${o.id}`} className="account__order">
                    <span className="account__photos">
                      {o.items.slice(0, 3).map((i, n) => (
                        <img key={n} src={thumb(i.image)} alt="" width="84" height="84" loading="lazy" />
                      ))}
                    </span>
                    <span className="account__what">
                      <strong>{o.items.map((i) => `${i.qty > 1 ? `${i.qty} × ` : ''}${i.title}`).join(', ')}</strong>
                      <span className="soft">
                        {orderCode(o.number)}, {formatDate(o.date)}
                      </span>
                      <span className={`account__state is-${o.status}`}>
                        {customerLabel(o.status)}
                        {o.status === 'shipped' && o.expected_delivery && `, expected by ${formatDate(o.expected_delivery)}`}
                      </span>
                    </span>
                    <span className="account__total">{usd(o.total)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="account__none">
              <BoxIcon size={28} />
              <p>No orders with this email yet.</p>
              <Link to="/shop" className="btn">
                See all lighting
              </Link>
            </div>
          )}
        </section>
        <aside>
          <Address customer={customer} />
          <Link to="/wishlist" className="account__row">
            <HeartIcon /> Wishlist <span className="soft">{plural(wishlist.length, 'light')}</span>
          </Link>
          <button type="button" className="account__row" onClick={() => logOut().catch((e) => setProblem(e.message))}>
            <SignOutIcon /> Log out
          </button>
          {problem && (
            <p className="problem" role="alert">
              {problem}
            </p>
          )}
        </aside>
      </div>
    </div>
  )
}

function Address({ customer }) {
  const { saveAddress } = useAccount()
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState(EMPTY_ADDRESS)
  const [problems, setProblems] = useState({})
  const [busy, setBusy] = useState(false)
  const ref = useRef(null)

  const bind = (name) => ({
    value: form[name],
    problem: problems[name],
    onChange: (e) => {
      setForm({ ...form, [name]: e.target.value })
      setProblems({ ...problems, [name]: null })
    },
  })
  const submit = async (e) => {
    e.preventDefault()
    const found = Object.fromEntries(Object.entries(ADDRESS_CHECKS).map(([name, test]) => [name, test(form[name])]).filter(([, p]) => p))
    setProblems(found)
    if (Object.keys(found).length) return focusProblem(ref.current)
    setBusy(true)
    try {
      await saveAddress(form)
      setEditing(false)
    } catch (err) {
      setProblems({ [err.field ?? 'form']: err.message })
    } finally {
      setBusy(false)
    }
  }

  if (editing) {
    return (
      <form className="form account__address" onSubmit={submit} noValidate ref={ref}>
        <h2>Delivery address</h2>
        <AddressFields bind={bind} />
        {problems.form && (
          <p className="problem" role="alert">
            {problems.form}
          </p>
        )}
        <div className="account__buttons">
          <button type="submit" className="btn" disabled={busy}>
            {busy ? 'Saving…' : 'Save address'}
          </button>
          <button type="button" className="btn btn--line" disabled={busy} onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
      </form>
    )
  }
  return (
    <div className="account__address">
      <h2>Delivery address</h2>
      {customer.address ? (
        <address>
          {addressLines(customer.address).map((l) => (
            <span key={l}>{l}</span>
          ))}
        </address>
      ) : (
        <p className="soft">Save it once and checkout fills it in.</p>
      )}
      <button
        type="button"
        className="link"
        onClick={() => {
          setForm({ ...EMPTY_ADDRESS, ...customer.address })
          setProblems({})
          setEditing(true)
        }}
      >
        {customer.address ? 'Change address' : 'Add an address'}
      </button>
    </div>
  )
}
