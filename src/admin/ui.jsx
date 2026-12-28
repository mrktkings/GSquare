import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { BackIcon, CloseIcon } from '../components/Icons.jsx'
import { STATUSES } from '../data/orders.js'
import useModal from '../hooks/useModal.js'

export function Head({ title, note, back, children }) {
  return (
    <header className="ahead">
      <div>
        {back && (
          <Link to={back.to} className="aback">
            <BackIcon size={18} /> {back.label}
          </Link>
        )}
        <h1>{title}</h1>
        {note && <p className="soft">{note}</p>}
      </div>
      {children && <div className="ahead__actions">{children}</div>}
    </header>
  )
}

export function Panel({ title, note, action, className = '', children }) {
  const id = useId()
  return (
    <section className={`panel ${className}`} aria-labelledby={title ? id : undefined}>
      {title && (
        <div className="panel__head">
          <div>
            <h2 id={id}>{title}</h2>
            {note && <p className="soft">{note}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export const Loading = () => (
  <p className="soft aload" aria-busy="true">
    Loading…
  </p>
)

export const LoadError = ({ onRetry }) => (
  <p className="problem" role="alert">
    This didn’t load.{' '}
    <button type="button" className="link" onClick={onRetry}>
      Try again
    </button>
  </p>
)

export const Status = ({ status }) => <span className={`status status--${STATUSES[status].tone}`}>{STATUSES[status].label}</span>

// A row of choices above a list, with how many are in each.
export function Tabs({ label, options, value, onChange }) {
  return (
    <div className="tabs scroll-x" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
          {o.count != null && <span className="tabs__n">{o.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Switch({ checked, onChange, label, hideLabel, disabled }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch__track" aria-hidden="true" />
      <span className={hideLabel ? 'sr-only' : ''}>{label}</span>
    </label>
  )
}

export function Dialog({ title, onClose, children, wide }) {
  const id = useId()
  const ref = useModal(onClose)
  return (
    <div className="overlay overlay--middle" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`dialog${wide ? ' dialog--wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} ref={ref}>
        <button type="button" className="icon-btn dialog__close" aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </div>
  )
}

// Asks once more before something that can't be undone.
export function Confirm({ title, children, action, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  return (
    <Dialog title={title} onClose={onClose}>
      <div>{children}</div>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="buttons">
        <button type="button" className="btn btn--line" onClick={onClose}>
          Keep it
        </button>
        <button
          type="button"
          className="btn btn--bad"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await onConfirm()
            } catch (err) {
              console.error(err)
              setProblem('That didn’t work. Please try again.')
              setBusy(false)
            }
          }}
        >
          {action}
        </button>
      </div>
    </Dialog>
  )
}

// Has the menu count again, after an order ships or a message is read.
export const recount = () => window.dispatchEvent(new Event('admin:recount'))

// Says a save worked, in the corner, for a few seconds.
export function Toast({ text, onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 3500)
    return () => clearTimeout(t)
  }, [text, onDone])
  return (
    <p className="toast" role="status">
      {text}
    </p>
  )
}

// `first` is something to say straight away.
export function useToast(first = '') {
  const [text, setText] = useState(first)
  const clear = useRef(() => setText('')).current
  return [text ? <Toast text={text} onDone={clear} /> : null, setText]
}

// Runs `refresh` every so often while the page is on screen, and whenever someone comes back
// to it, so the admin's lists keep up with new orders by themselves. It rests once nobody has
// touched the page for a while: a tab left open would otherwise keep the database awake, and
// Amplify charges for that.
const EVERY = 20_000
const REST_AFTER = 10 * 60_000

export function useLive(refresh) {
  const latest = useRef(refresh)
  latest.current = refresh

  useEffect(() => {
    let touched = Date.now()
    const check = () => document.visibilityState === 'visible' && latest.current()
    const tick = () => Date.now() - touched < REST_AFTER && check()
    const touch = () => {
      const rested = Date.now() - touched >= REST_AFTER
      touched = Date.now()
      if (rested) check()
    }
    const back = () => {
      touched = Date.now()
      check()
    }
    const timer = setInterval(tick, EVERY)
    const signs = ['pointermove', 'pointerdown', 'keydown', 'wheel']
    signs.forEach((s) => window.addEventListener(s, touch, { passive: true }))
    document.addEventListener('visibilitychange', back)
    return () => {
      clearInterval(timer)
      signs.forEach((s) => window.removeEventListener(s, touch))
      document.removeEventListener('visibilitychange', back)
    }
  }, [])
}

// What's typed in a search box, once typing pauses, without the characters that would break
// the database's filter.
export function useSearch(text) {
  const [q, setQ] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim().replace(/[,()*%\\"]/g, ' ').trim()), 300)
    return () => clearTimeout(t)
  }, [text])
  return q
}
