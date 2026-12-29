import { Link } from 'react-router'
import Photo from '../components/Photo.jsx'
import usePageTitle from '../hooks/usePageTitle.js'

const shot = (path) => `/media/products/${path}.webp`
const STEPS = [
  ['The brass is cast', 'Molten brass is poured into a mold for each part.', shot('jali-candle-sconce/opal-cone-detail'), 'The pierced backplate of a Jali sconce'],
  ['The parts are joined', 'Shaped and fitted by hand. Then we check the wiring.', shot('lata-sconce/quilted-frost-detail'), 'The curling arm of a Lata sconce'],
  ['The finish is built up', 'Darkened slowly, rubbed back, then sealed.', shot('padma-sconce/champagne-ruffle-detail'), 'The lotus backplate of a Padma sconce'],
  ['The glass is made to match', 'Mosaic is set chip by chip. The rest is shaped in a mold.', shot('jali-double-sconce/confetti-mosaic-detail'), 'A shade in Confetti Mosaic'],
]
const FINISHES = [
  ['Antique brass', 'On every light in the shop'],
  ['Satin brass', 'Low sheen, made to order'],
  ['Polished brass', 'Bright and lacquered, made to order'],
  ['Exterior powder coat', 'For aluminum outdoor lights, made to order'],
]

export default function Craftsmanship() {
  usePageTitle('Craftsmanship')
  return (
    <div className="story">
      <div className="wrap page-head">
        <h1>How a light is made</h1>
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
          <Link to="/custom">Ask for another finish</Link>
        </p>
      </section>
    </div>
  )
}
