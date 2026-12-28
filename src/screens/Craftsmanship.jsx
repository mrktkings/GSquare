import { Link } from 'react-router'
import Photo from '../components/Photo.jsx'
import usePageTitle from '../hooks/usePageTitle.js'

const shot = (path) => `/media/products/${path}.webp`
const STEPS = [
  ['The brass is cast', 'Molten brass is poured into molds for each part: the backplate, the arm, the leaf cup. The relief you can feel, like the pierced screen of a Jali backplate, comes straight from the mold.', shot('jali-candle-sconce/opal-cone-detail'), 'The pierced backplate of a Jali sconce'],
  ['The parts are shaped and joined', 'Each part is machined and shaped by hand, then fitted together. We check the fit and the wiring before a light leaves the workshop.', shot('lata-sconce/quilted-frost-detail'), 'The curling arm of a Lata sconce'],
  ['The finish is built up', 'Antique brass is darkened slowly, then the raised parts are rubbed back so the pattern stands out. A clear coat seals it.', shot('padma-sconce/champagne-ruffle-detail'), 'The lotus backplate of a Padma sconce'],
  ['The glass is made to match', 'Mosaic shades are set chip by chip and grouted. Amber, cut and frosted glass is shaped in a mold, so the pattern has real depth.', shot('jali-double-sconce/confetti-mosaic-detail'), 'A shade in Confetti Mosaic'],
]
const FINISHES = [
  ['Antique brass', 'Darkened, rubbed back and sealed. The finish on every light in the shop.'],
  ['Satin brass', 'Brushed to a low sheen. Made to order.'],
  ['Polished brass', 'Buffed bright, then lacquered. Made to order.'],
  ['Exterior powder coat', 'For aluminum outdoor lights: cleaned, primed and coated. Made to order.'],
]

export default function Craftsmanship() {
  usePageTitle('Craftsmanship')
  return (
    <div className="story">
      <div className="wrap page-head">
        <h1>How a light is made</h1>
        <p>Cast in solid brass and finished by hand, so no two are exactly the same.</p>
      </div>
      <ol className="wrap steps">
        {STEPS.map(([title, text, image, alt], i) => (
          <li key={title}>
            <Photo src={image} alt={alt} sizes="(max-width: 900px) 100vw, 50vw" eager={i === 0} />
            <div>
              <h2>{title}</h2>
              <p>{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <section className="wrap section">
        <h2>Finishes</h2>
        <dl className="specs specs--wide">
          {FINISHES.map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <p>
          Want a finish that isn’t in the shop? <Link to="/custom">Ask for it as a custom piece.</Link>
        </p>
      </section>
    </div>
  )
}
