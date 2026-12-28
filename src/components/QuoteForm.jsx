import { useState } from 'react'
import { rpc } from '../lib/api.js'
import { trackLead } from '../lib/pixel.js'
import Field, { focusProblem, isEmail } from './Field.jsx'

// Asks about one light: for a price when it's sold by quote, or about a glass that's sold out. The
// message lands in admin → Messages.
export default function QuoteForm({ about, topic = 'quote', label = 'Request a price', start }) {
  const [open, setOpen] = useState(false)
  const [problems, setProblems] = useState({})
  const [state, setState] = useState('idle')

  if (state === 'done') {
    return (
      <p className="sent" role="status">
        <strong>Thank you, we’ve got it.</strong> We’ll reply within one business day.
      </p>
    )
  }
  if (!open) {
    return (
      <button type="button" className="btn btn--wide" onClick={() => setOpen(true)}>
        {label}
      </button>
    )
  }

  const submit = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const v = Object.fromEntries(new FormData(form))
    const found = {
      ...(!v.name.trim() && { name: 'Enter your name.' }),
      ...(!isEmail(v.email) && { email: 'Enter a valid email address.' }),
      ...(!v.message.trim() && { message: 'Write a short message.' }),
    }
    setProblems(found)
    if (Object.keys(found).length) return focusProblem(form)
    setState('sending')
    try {
      await rpc('send_message', { p_name: v.name, p_email: v.email, p_phone: v.phone, p_topic: topic, p_message: v.message })
      trackLead(topic)
      setState('done')
    } catch (err) {
      setProblems({ form: err.message })
      setState('idle')
    }
  }

  return (
    <form className="quote" onSubmit={submit} noValidate>
      <div className="pairs">
        <Field label="Name" name="name" autoComplete="name" problem={problems.name} autoFocus />
        <Field label="Email" name="email" type="email" autoComplete="email" problem={problems.email} />
      </div>
      <Field label="Phone" name="phone" type="tel" autoComplete="tel" optional />
      <Field label="Message" name="message" as="textarea" rows={4} maxLength={2000} defaultValue={start ?? `Please send me a price for the ${about}. How many: 1. ZIP code: `} problem={problems.message} />
      {problems.form && (
        <p className="problem" role="alert">
          {problems.form}
        </p>
      )}
      <button type="submit" className="btn btn--wide" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Send'}
      </button>
    </form>
  )
}
