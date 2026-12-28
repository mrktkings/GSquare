import { useState } from 'react'
import { Link } from 'react-router'
import { rpc } from '../lib/api.js'
import { telLink, whatsappLink } from '../lib/format.js'
import { trackLead } from '../lib/pixel.js'
import { POLICIES } from '../data/policies.js'
import { useCatalog } from '../store/CatalogContext.jsx'
import { FacebookIcon, InstagramIcon, PinterestIcon, TikTokIcon } from './Icons.jsx'

const SOCIAL = [
  ['instagram', 'Instagram', InstagramIcon],
  ['facebook', 'Facebook', FacebookIcon],
  ['pinterest', 'Pinterest', PinterestIcon],
  ['tiktok', 'TikTok', TikTokIcon],
]

export default function Footer() {
  const { categories, settings } = useCatalog()
  const { contact } = settings
  const social = SOCIAL.filter(([id]) => contact[id])

  return (
    <footer className="footer">
      <div className="wrap footer__top">
        <div className="footer__brand">
          <img src="/media/brand/logo.png" alt="G Square Home Decor" width="492" height="189" loading="lazy" />
          <p>Antique brass lighting, handcrafted in India and shipped across the United States.</p>
          <Newsletter />
        </div>
        <Column title="Shop" links={[['/shop', 'All lighting'], ...categories.map((c) => [`/shop/${c.id}`, c.label]), ['/glass', 'Glass library'], ['/size-guide', 'Size guide'], ['/custom', 'Custom and trade']]} />
        <Column title="Help" links={[['/track', 'Track an order'], ['/faq', 'Questions'], ['/policies/shipping', 'Shipping'], ['/policies/returns', 'Returns'], ['/contact', 'Contact']]} />
        <div className="footer__col">
          <h2>Get in touch</h2>
          <ul>
            <li>
              <a href={`mailto:${contact.email}`}>{contact.email}</a>
            </li>
            {contact.phone && (
              <li>
                <a href={telLink(contact.phone)}>{contact.phone}</a>
              </li>
            )}
            {contact.whatsapp && (
              <li>
                <a href={whatsappLink(contact.whatsapp)} target="_blank" rel="noreferrer">
                  WhatsApp
                </a>
              </li>
            )}
            {contact.hours && <li>{contact.hours}</li>}
          </ul>
          {social.length > 0 && (
            <ul className="footer__social">
              {social.map(([id, label, Icon]) => (
                <li key={id}>
                  <a href={contact[id]} target="_blank" rel="noreferrer" aria-label={label} className="icon-btn">
                    <Icon />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="wrap footer__end">
        <span>© {new Date().getFullYear()} G Square Home Decor</span>
        <ul>
          <li>
            <Link to="/about">About</Link>
          </li>
          <li>
            <Link to="/craftsmanship">Craftsmanship</Link>
          </li>
          {POLICIES.filter((p) => p.slug === 'privacy' || p.slug === 'terms').map((p) => (
            <li key={p.slug}>
              <Link to={`/policies/${p.slug}`}>{p.title}</Link>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  )
}

function Column({ title, links }) {
  return (
    <div className="footer__col">
      <h2>{title}</h2>
      <ul>
        {links.map(([to, label]) => (
          <li key={to}>
            <Link to={to}>{label}</Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Newsletter() {
  const [state, setState] = useState('idle') // idle | sending | done | an error message
  const submit = async (e) => {
    e.preventDefault()
    const email = new FormData(e.currentTarget).get('email').trim()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setState('Enter a valid email address.')
    setState('sending')
    try {
      await rpc('subscribe', { p_email: email })
      trackLead('Newsletter')
      setState('done')
    } catch (err) {
      setState(err.message)
    }
  }
  if (state === 'done') {
    return (
      <p className="newsletter__done" role="status">
        You’re on the list. We’ll write when there’s a new design or an offer.
      </p>
    )
  }
  const problem = state !== 'idle' && state !== 'sending' && state
  return (
    <form className="newsletter" onSubmit={submit} noValidate>
      <label htmlFor="newsletter-email">New designs and offers by email</label>
      <div>
        <input id="newsletter-email" name="email" type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={!!problem} aria-describedby={problem ? 'newsletter-problem' : undefined} />
        <button type="submit" className="btn btn--brass" disabled={state === 'sending'}>
          Sign up
        </button>
      </div>
      {problem && (
        <p className="problem" id="newsletter-problem" role="alert">
          {problem}
        </p>
      )}
    </form>
  )
}
