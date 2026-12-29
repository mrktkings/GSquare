import { Link } from 'react-router'
import Photo from '../components/Photo.jsx'
import usePageTitle from '../hooks/usePageTitle.js'

const NAMES = [
  ['Jali', 'pierced stone screen', 'jali-sconce/opal-bell-cutout', '/products/jali-sconce'],
  ['Padma', 'lotus', 'padma-sconce/opal-cone-cutout', '/products/padma-sconce'],
  ['Patra', 'leaf', 'patra-sconce/opal-tulip-cutout', '/products/patra-sconce'],
  ['Hansa', 'swan', 'hansa-sconce/quilted-frost-cutout', '/products/hansa-sconce'],
  ['Lata', 'vine', 'lata-sconce/quilted-frost-cutout', '/products/lata-sconce'],
]

export default function About() {
  usePageTitle('About')
  return (
    <div className="story">
      <div className="wrap page-head">
        <h1>Brass lighting, made by hand in India</h1>
      </div>
      <div className="wrap">
        <Photo src="/media/products/jali-candle-sconce/amber-leaf-fireplace.webp" alt="Two Jali Candle-Arm Sconces either side of a stone fireplace" className="story__wide" sizes="100vw" eager />
      </div>
      <section className="wrap story__cols">
        <h2>What we care about</h2>
        <dl>
          <div>
            <dt>Proportion</dt>
            <dd>The arm, backplate and glass are drawn together.</dd>
          </div>
          <div>
            <dt>Longevity</dt>
            <dd>Solid brass and standard US wiring, so it can be repaired.</dd>
          </div>
          <div>
            <dt>Patina</dt>
            <dd>Raised parts brighten with touch. Hollows stay dark.</dd>
          </div>
        </dl>
      </section>
      <section className="wrap section">
        <h2>What the names mean</h2>
        <ul className="names">
          {NAMES.map(([name, meaning, image, to]) => (
            <li key={name}>
              <Link to={to}>
                <Photo src={`/media/products/${image}.webp`} sizes="(max-width: 700px) 45vw, 18vw" />
                <strong>{name}</strong>
                <span>{meaning}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="wrap story__end">
        <Link to="/craftsmanship" className="btn">
          See how they’re made
        </Link>
      </section>
    </div>
  )
}
