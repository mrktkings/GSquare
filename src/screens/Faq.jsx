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
        ['Where do you ship?', `To addresses in the United States, by standard ground service. ${cost}`],
        ['How do I follow my order?', <>We email you a tracking number when it ships. It’s also on your order page. <Link to="/track">Track an order</Link>.</>],
        ['What if the box is damaged?', 'Write the damage on the delivery receipt, take photos of the box and the light, and contact us before you unpack further.'],
        ['Can I return a light?', <>Contact us before it’s installed. The details are in <Link to="/policies/returns">returns and refunds</Link>.</>],
      ],
    ],
    [
      'Choosing a light',
      [
        ['Can I have a design in a glass that isn’t listed for it?', <>Often, yes. <Link to="/custom">Send us a request</Link> with the design and the glass.</>],
        ['How do I pick the right size?', <>Use the <Link to="/size-guide">size and height guide</Link>. It works out a chandelier width from your room.</>],
        ['Will mine look exactly like the photo?', 'Very close, but not identical. The brass is finished by hand and mosaic glass is set by hand, so color and pattern vary a little.'],
      ],
    ],
    [
      'Installing and care',
      [
        ['Do they work with US wiring?', 'Yes. They’re made for 120 V and a standard US junction box.'],
        ['Can I install it myself?', 'We recommend a licensed electrician, who will also check that the ceiling or wall can carry the weight.'],
        ['How do I clean antique brass?', 'Switch the light off and let it cool, then wipe it with a soft dry cloth. Don’t use brass polish: it takes the antique finish off.'],
      ],
    ],
    [
      'Custom and trade',
      [
        ['Do you make pieces to measure?', <>Yes: sizes, finishes, glass and quantities. <Link to="/custom">Start a project</Link> with a drawing or a photo.</>],
        ['Do you work with designers and hotels?', 'Yes. Tell us about the project and we’ll set up trade terms with you.'],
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
