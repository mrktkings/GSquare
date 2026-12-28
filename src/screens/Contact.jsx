import { useState } from 'react'
import { Link } from 'react-router'
import Field, { focusProblem, isEmail } from '../components/Field.jsx'
import { ClockIcon, MailIcon, PhoneIcon, WhatsAppIcon } from '../components/Icons.jsx'
import usePageTitle from '../hooks/usePageTitle.js'
import { rpc } from '../lib/api.js'
import { telLink, whatsappLink } from '../lib/format.js'
import { trackLead } from '../lib/pixel.js'
import { useCatalog } from '../store/CatalogContext.jsx'

const TOPICS = [
  ['general', 'A light or a question'],
  ['order', 'An order I placed'],
  ['quote', 'A price or quote'],
]

export default function Contact() {
  usePageTitle('Contact')
  const { contact } = useCatalog().settings
  const [problems, setProblems] = useState({})
  const [state, setState] = useState('idle')

  const submit = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const v = Object.fromEntries(new FormData(form))
    const found = {
      ...(!v.name.trim() && { name: 'Enter your name.' }),
      ...(!isEmail(v.email) && { email: 'Enter a valid email address.' }),
      ...(!v.message.trim() && { message: 'Write your message.' }),
    }
    setProblems(found)
    if (Object.keys(found).length) return focusProblem(form)
    setState('sending')
    try {
      await rpc('send_message', { p_name: v.name, p_email: v.email, p_phone: v.phone, p_topic: v.topic, p_message: v.message })
      trackLead('Contact')
      setState('done')
    } catch (err) {
      setProblems({ form: err.message })
      setState('idle')
    }
  }

  return (
    <div className="wrap contact">
      <div className="page-head">
        <h1>Contact us</h1>
        <p>We reply within one business day.</p>
      </div>
      <div className="contact__cols">
        {state === 'done' ? (
          <div className="sent" role="status">
            <h2>Thank you, we’ve got your message</h2>
            <p>We’ll reply by email within one business day.</p>
          </div>
        ) : (
          <form className="form" onSubmit={submit} noValidate>
            <Field label="What is it about?" name="topic" as="select">
              {TOPICS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </Field>
            <div className="pairs">
              <Field label="Name" name="name" autoComplete="name" maxLength={120} problem={problems.name} />
              <Field label="Email" name="email" type="email" autoComplete="email" maxLength={200} problem={problems.email} />
            </div>
            <Field label="Phone" name="phone" type="tel" autoComplete="tel" maxLength={30} optional />
            <Field label="Message" name="message" as="textarea" rows={6} maxLength={4000} problem={problems.message} hint="If it’s about an order, add the number, like GSQ-1024." />
            {problems.form && (
              <p className="problem" role="alert">
                {problems.form}
              </p>
            )}
            <button type="submit" className="btn" disabled={state === 'sending'}>
              {state === 'sending' ? 'Sending…' : 'Send message'}
            </button>
          </form>
        )}
        <aside className="contact__side">
          <ul>
            <li>
              <MailIcon />
              <a href={`mailto:${contact.email}`}>{contact.email}</a>
            </li>
            {contact.phone && (
              <li>
                <PhoneIcon />
                <a href={telLink(contact.phone)}>{contact.phone}</a>
              </li>
            )}
            {contact.whatsapp && (
              <li>
                <WhatsAppIcon size={22} />
                <a href={whatsappLink(contact.whatsapp)} target="_blank" rel="noreferrer">
                  Message us on WhatsApp
                </a>
              </li>
            )}
            {contact.hours && (
              <li>
                <ClockIcon />
                {contact.hours}
              </li>
            )}
          </ul>
          <p>
            Planning a custom piece or a trade order? The <Link to="/custom">project form</Link> takes drawings and photos.
          </p>
        </aside>
      </div>
    </div>
  )
}
