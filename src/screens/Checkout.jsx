import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import AddressFields, { ADDRESS_CHECKS, EMPTY_ADDRESS } from '../components/AddressFields.jsx'
import { CartLine } from '../components/CartDrawer.jsx'
import Field, { focusProblem, isEmail } from '../components/Field.jsx'
import { CloseIcon } from '../components/Icons.jsx'
import useModal from '../hooks/useModal.js'
import usePageTitle from '../hooks/usePageTitle.js'
import { rpc, send } from '../lib/api.js'
import { usd } from '../lib/format.js'
import { trackCheckout, trackPurchase } from '../lib/pixel.js'
import { pay } from '../lib/razorpay.js'
import { useAccount } from '../store/AccountContext.jsx'
import { useCatalog } from '../store/CatalogContext.jsx'
import { rememberOrder, shippingFor, useStore } from '../store/StoreContext.jsx'

const FORM_KEY = 'g-square:checkout:v1'
const CHECKS = { email: (v) => !isEmail(v) && 'Enter a valid email address.', ...ADDRESS_CHECKS }
const EMPTY = { email: '', ...EMPTY_ADDRESS }

// The address stays in this browser for the visit, so a closed tab or a failed payment doesn't
// mean typing it again.
function savedForm() {
  try {
    return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(FORM_KEY)) }
  } catch {
    return EMPTY
  }
}

const reasonFor = (r) => (r.reason === 'minimum' ? `That code is for orders of ${usd(r.minimum)} or more.` : r.reason === 'ended' ? 'That code has ended.' : 'That code isn’t valid.')

export default function Checkout() {
  usePageTitle('Checkout')
  const navigate = useNavigate()
  const { settings, reload, ready } = useCatalog()
  const { lines, subtotal, clearCart } = useStore()
  const [form, setForm] = useState(savedForm)
  const [problems, setProblems] = useState({})
  const [busy, setBusy] = useState('')
  const [code, setCode] = useState('')
  const [promo, setPromo] = useState(null) // { code, discount, percent } once accepted
  const [promoProblem, setPromoProblem] = useState('')
  const [pretend, setPretend] = useState(null)
  const formRef = useRef(null)
  const paid = useRef(false)

  // A logged-in customer's details, unless they've started typing others.
  const { customer } = useAccount()
  useEffect(() => {
    if (!customer) return
    setForm((f) => ({ ...f, email: f.email || customer.email, ...(customer.address && !f.name && !f.line1 ? customer.address : {}) }))
  }, [customer])

  // Prices and stock must be right this minute.
  useEffect(() => {
    reload()
  }, [reload])

  const counted = useRef(false)
  useEffect(() => {
    if (!ready || !lines.length || counted.current) return
    counted.current = true
    trackCheckout(lines, subtotal)
  }, [ready, lines, subtotal])

  // The code's discount follows the cart; the database works it out.
  useEffect(() => {
    if (!promo) return
    let live = true
    rpc('promo_discount', { p_code: promo.code, p_subtotal: subtotal }).then(
      (r) => {
        if (!live) return
        if (r.ok) setPromo((now) => (now && now.discount === r.discount ? now : r))
        else {
          setPromo(null)
          setPromoProblem(reasonFor(r))
        }
      },
      () => {},
    )
    return () => {
      live = false
    }
  }, [subtotal, promo])

  const discount = promo?.discount ?? 0
  const shipping = shippingFor(subtotal - discount, settings)
  const total = subtotal - discount + shipping
  const blocked = lines.some((l) => l.soldOut || l.over)

  const set = (name) => (e) => {
    const next = { ...form, [name]: e.target.value }
    setForm(next)
    if (problems[name]) setProblems({ ...problems, [name]: CHECKS[name]?.(e.target.value) || null })
    try {
      sessionStorage.setItem(FORM_KEY, JSON.stringify(next))
    } catch {
      // Only a convenience.
    }
  }
  const check = (name) => () => form[name] && setProblems((p) => ({ ...p, [name]: CHECKS[name](form[name]) || null }))
  const bind = (name) => ({ value: form[name], onChange: set(name), onBlur: CHECKS[name] ? check(name) : undefined, problem: problems[name] })

  const applyCode = async (e) => {
    e.preventDefault()
    if (!code.trim()) return
    setPromoProblem('')
    try {
      const r = await rpc('promo_discount', { p_code: code, p_subtotal: subtotal })
      if (!r.ok) return setPromoProblem(reasonFor(r))
      setPromo(r)
      setCode('')
    } catch (err) {
      setPromoProblem(err.message)
    }
  }

  // To the order's page, with the cart and form cleared.
  const finish = (order) => {
    paid.current = true
    rememberOrder({ id: order.orderId, number: order.number, total: order.amount, date: new Date().toISOString() })
    try {
      sessionStorage.removeItem(FORM_KEY)
    } catch {
      // Fine either way.
    }
    navigate(`/orders/${order.orderId}`, { replace: true })
    clearCart()
  }

  const confirm = async (order, proof) => {
    setBusy('Confirming your payment…')
    try {
      await send('verify-payment', { orderId: order.orderId, ...proof })
      trackPurchase(order.number, lines, order.amount)
    } catch (err) {
      // Razorpay has said it went through, so paying again would be wrong. The order's page shows
      // it as paid once Razorpay has told the shop too (src/pages/api/razorpay-webhook.ts).
      console.error(err)
    }
    finish(order)
  }

  const submit = async (e) => {
    e.preventDefault()
    const found = Object.fromEntries(Object.entries(CHECKS).map(([name, test]) => [name, test(form[name])]).filter(([, p]) => p))
    setProblems(found)
    if (Object.keys(found).length) return focusProblem(formRef.current)
    setBusy('Opening the payment window…')
    try {
      const { email, ...address } = form
      const order = await send('create-order', { email, address, code: promo?.code ?? null, lines: lines.map((l) => ({ variantId: l.variantId, qty: l.qty })) })
      if (order.pretend) {
        setBusy('')
        return setPretend(order)
      }
      await confirm(order, await pay(order))
    } catch (err) {
      setBusy('')
      if (err.code === 'out_of_stock' || err.code === 'unavailable') reload()
      if (err.code?.startsWith?.('code_')) setPromo(null)
      setProblems(err.field ? { [err.field]: err.message } : { form: err.message })
      if (err.field) focusProblem(formRef.current)
    }
  }

  if (!lines.length && !paid.current) {
    if (!ready) return <div className="page-wait" />
    return (
      <div className="wrap note-page">
        <h1>Your cart is empty</h1>
        <Link to="/shop" className="btn">
          See all lighting
        </Link>
      </div>
    )
  }

  return (
    <div className="wrap checkout">
      <h1>Checkout</h1>
      <form className="form checkout__form" onSubmit={submit} noValidate ref={formRef} id="checkout">
        <h2>Contact</h2>
        {!customer && (
          <p className="checkout__login">
            Ordered before? <Link to="/account?next=/checkout">Log in</Link> to fill this in.
          </p>
        )}
        <Field label="Email" name="email" type="email" autoComplete="email" hint="For your confirmation and tracking." {...bind('email')} />
        <h2>Deliver to</h2>
        <AddressFields bind={bind} />
      </form>

      <aside className="checkout__side" aria-label="Your order">
        <h2>Your order</h2>
        <ul className="lines">
          {lines.map((l) => (
            <CartLine key={l.variantId} line={l} />
          ))}
        </ul>
        {promo ? (
          <p className="promo__on">
            <span>
              Code <strong>{promo.code}</strong> added
            </span>
            <button type="button" className="link" onClick={() => setPromo(null)}>
              Remove
            </button>
          </p>
        ) : (
          <form className="promo" onSubmit={applyCode}>
            <Field label="Discount code" name="code" value={code} autoCapitalize="characters" autoComplete="off" maxLength={20} problem={promoProblem} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button type="submit" className="btn btn--line">
              Apply
            </button>
          </form>
        )}
        <dl className="sums" aria-live="polite">
          <div>
            <dt>Subtotal</dt>
            <dd>{usd(subtotal)}</dd>
          </div>
          {discount > 0 && (
            <div>
              <dt>Code {promo.code}</dt>
              <dd>−{usd(discount)}</dd>
            </div>
          )}
          <div>
            <dt>Shipping</dt>
            <dd>{shipping ? usd(shipping) : 'Free'}</dd>
          </div>
          <div className="sums__total">
            <dt>Total</dt>
            <dd>{usd(total)}</dd>
          </div>
        </dl>
        {problems.form && (
          <p className="problem" role="alert">
            {problems.form}
          </p>
        )}
        <button type="submit" form="checkout" className="btn btn--wide" disabled={!!busy || blocked || !ready}>
          {busy || `Pay ${usd(total)}`}
        </button>
        <p className="soft checkout__small">
          Paid through Razorpay. By paying you accept our <Link to="/policies/terms">terms of sale</Link>.
        </p>
      </aside>

      {pretend && (
        <PretendPayment
          order={pretend}
          onPay={() => {
            setPretend(null)
            confirm(pretend, { pretend: true })
          }}
          onClose={() => {
            setPretend(null)
            setProblems({ form: 'Payment cancelled. Your cart is still here.' })
          }}
        />
      )}
    </div>
  )
}

// Only ever seen with "npm run dev" on your own computer, where there are no Razorpay keys.
function PretendPayment({ order, onPay, onClose }) {
  const ref = useModal(onClose)
  return (
    <div className="overlay overlay--middle">
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="pretend-title" ref={ref}>
        <button type="button" className="icon-btn dialog__close" aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>
        <h2 id="pretend-title">Pretend payment</h2>
        <p>This is your computer’s copy of the shop, with no payment keys. On the live site, Razorpay’s window opens here.</p>
        <button type="button" className="btn btn--wide" onClick={onPay}>
          Pretend to pay {usd(order.amount)}
        </button>
      </div>
    </div>
  )
}
