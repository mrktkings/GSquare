import { Link } from 'react-router'
import usePageTitle from '../hooks/usePageTitle.js'
import { usd } from '../lib/format.js'
import { useCatalog } from '../store/CatalogContext.jsx'

export default function Faq() {
  usePageTitle('Questions and answers')
  const { settings } = useCatalog()
  const cost = settings.shippingFee ? `Shipping is ${usd(settings.shippingFee)}${settings.freeFrom ? `, and free on orders of ${usd(settings.freeFrom)} or more` : ''}.` : 'Shipping is free.'
  const groups = [
    [
      'Orders and shipping',
      [
        ['Where do you ship?', `Across the United States, by ground. ${cost}`],
        ['How do I follow my order?', <>We email you a tracking number when it ships. <Link to="/track">Track an order</Link>.</>],
        ['What if the box is damaged?', 'Write it on the delivery receipt, take photos, and contact us before you unpack further.'],
        ['Can I return a light?', <>Contact us before it’s installed. See <Link to="/policies/returns">returns and refunds</Link>.</>],
      ],
    ],
    [
      'Choosing a light',
      [
        ['Can I have a different glass?', <>Often, yes. <Link to="/custom">Send us a request</Link>.</>],
        ['How do I pick the right size?', <>Use the <Link to="/size-guide">size guide</Link>.</>],
        ['Will mine look exactly like the photo?', 'Very close. It’s made by hand, so color and pattern vary a little.'],
      ],
    ],
    [
      'Installing and care',
      [
        ['Do they work with US wiring?', 'Yes: 120 V and a standard US junction box.'],
        ['Can I install it myself?', 'Use a licensed electrician, who can also check that the ceiling or wall can carry the weight.'],
        ['How do I clean antique brass?', 'Let it cool, then wipe with a soft dry cloth. Brass polish takes the finish off.'],
      ],
    ],
    [
      'Custom and trade',
      [
        ['Do you make pieces to measure?', <>Yes. <Link to="/custom">Start a project</Link>.</>],
        ['Do you work with designers and hotels?', 'Yes, with trade terms. <Link to="/custom">Tell us about the project</Link>.'],
      ],
    ],
  ]
  return (
    <div className="wrap faq">
      <div className="page-head">
        <h1>Questions and answers</h1>
        <p>
          Something else? <Link to="/contact">Write to us</Link>.
        </p>
      </div>
      {groups.map(([title, list]) => (
        <section key={title}>
          <h2>{title}</h2>
          <div className="folds">
            {list.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
