import { Link } from 'react-router'
import Photo from '../components/Photo.jsx'
import usePageTitle from '../hooks/usePageTitle.js'

const NAMES = [
  ['Jali', 'the pierced stone screens of Indian palaces', 'jali-sconce/opal-bell-cutout', '/products/jali-sconce'],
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
        <h1>Brass lighting from the hands of Indian artisans</h1>
        <p>G Square Home Decor makes chandeliers and sconces in antique brass, and ships them to homes across the United States.</p>
      </div>
      <div className="wrap">
        <Photo src="/media/products/jali-candle-sconce/amber-leaf-fireplace.webp" alt="Two Jali Candle-Arm Sconces either side of a stone fireplace" className="story__wide" sizes="100vw" eager />
      </div>
      <section className="wrap story__cols">
        <h2>What we care about</h2>
        <dl>
          <div>
            <dt>Proportion</dt>
            <dd>A light should suit the room when it’s off as well as when it’s on. We draw the arm, the backplate and the glass together.</dd>
          </div>
          <div>
            <dt>Longevity</dt>
            <dd>We use solid brass and standard US wiring, so a light can be repaired, rewired and handed on.</dd>
          </div>
          <div>
            <dt>Patina</dt>
            <dd>Antique brass keeps changing slowly. The raised parts brighten where they’re touched, and the hollows stay dark.</dd>
          </div>
        </dl>
      </section>
      <section className="wrap section">
        <h2>Where the names come from</h2>
        <ul className="names">
          {NAMES.map(([name, meaning, image, to]) => (
            <li key={name}>
              <Link to={to}>
                <Photo src={`/media/products/${image}.webp`} sizes="(max-width: 700px) 45vw, 18vw" />
                <strong>{name}</strong>
                <span>means {meaning}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="wrap story__end">
        <h2>See how they’re made</h2>
        <Link to="/craftsmanship" className="btn">
          Craftsmanship
        </Link>
      </section>
    </div>
  )
}
