import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { CartLine } from '../components/CartDrawer.jsx'
import Field, { focusProblem, isEmail } from '../components/Field.jsx'
import { CloseIcon } from '../components/Icons.jsx'
import { STATES } from '../data/catalog.js'
import useModal from '../hooks/useModal.js'
import usePageTitle from '../hooks/usePageTitle.js'
import { rpc, send } from '../lib/api.js'
import { usd } from '../lib/format.js'
import { trackCheckout, trackPurchase } from '../lib/pixel.js'
import { pay } from '../lib/razorpay.js'
import { useCatalog } from '../store/CatalogContext.jsx'
import { rememberOrder, shippingFor, useStore } from '../store/StoreContext.jsx'

const FORM_KEY = 'g-square:checkout:v1'
const CHECKS = {
  email: (v) => !isEmail(v) && 'Enter a valid email address.',
  name: (v) => v.trim().length < 2 && 'Enter the full name for delivery.',
  line1: (v) => v.trim().length < 3 && 'Enter the street address.',
  city: (v) => v.trim().length < 2 && 'Enter the city.',
  state: (v) => !v && 'Choose the state.',
  zip: (v) => !/^\d{5}(-\d{4})?$/.test(v.trim()) && 'Enter a 5-digit ZIP code.',
  phone: (v) => v.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '').length !== 10 && 'Enter a 10-digit US phone number.',
}
const EMPTY = { email: '', name: '', line1: '', line2: '', city: '', state: '', zip: '', phone: '' }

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
  const field = (name, label, more = {}) => <Field label={label} name={name} value={form[name]} onChange={set(name)} onBlur={CHECKS[name] ? check(name) : undefined} problem={problems[name]} {...more} />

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
        <p>Pick a brass design, then the glass you like.</p>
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
        {field('email', 'Email', { type: 'email', autoComplete: 'email', hint: 'For your confirmation and tracking. No account needed.' })}
        <h2>Deliver to</h2>
        {field('name', 'Full name', { autoComplete: 'name' })}
        {field('line1', 'Street address', { autoComplete: 'address-line1' })}
        {field('line2', 'Apartment, suite or floor', { autoComplete: 'address-line2', optional: true })}
        {field('city', 'City', { autoComplete: 'address-level2' })}
        <div className="pairs">
          <Field label="State" name="state" as="select" autoComplete="address-level1" value={form.state} onChange={set('state')} problem={problems.state}>
            <option value="">Choose</option>
            {Object.entries(STATES).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Field>
          {field('zip', 'ZIP code', { inputMode: 'numeric', autoComplete: 'postal-code', maxLength: 10 })}
        </div>
        {field('phone', 'Phone', { type: 'tel', autoComplete: 'tel', hint: 'For the delivery driver.' })}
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
          Payment is taken by Razorpay. By paying you accept our <Link to="/policies/terms">terms of sale</Link>.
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
