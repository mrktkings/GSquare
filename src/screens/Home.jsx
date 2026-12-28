import { Link } from 'react-router'
import DimmerHero from '../components/DimmerHero.jsx'
import LoadFailed from '../components/LoadFailed.jsx'
import PairingBoard from '../components/PairingBoard.jsx'
import Photo from '../components/Photo.jsx'
import ProductCard, { CardSkeletons } from '../components/ProductCard.jsx'
import SizeTool from '../components/SizeTool.jsx'
import { ROOMS } from '../data/catalog.js'
import usePageTitle from '../hooks/usePageTitle.js'
import { plural } from '../lib/format.js'
import { useCatalog } from '../store/CatalogContext.jsx'

const shot = (path) => `/media/products/${path}.webp`

export default function Home() {
  usePageTitle('')
  const { products, glasses, ready, failed } = useCatalog()
  const mosaics = glasses.filter((g) => g.family === 'mosaic')
  // Whole rows only: four or eight.
  const picked = products.filter((p) => p.featured)
  const featured = picked.slice(0, picked.length >= 8 ? 8 : 4)
  const kinds = [
    ['/shop/chandeliers', 'Chandeliers', shot('lata-chandelier/clear-diamond-cut-foyer'), products.filter((p) => p.category === 'chandeliers')],
    ['/shop/wall-sconces?lights=1', 'Single sconces', shot('jali-candle-sconce/champagne-ruffle-stone-hall'), products.filter((p) => p.category === 'wall-sconces' && p.lights === 1)],
    ['/shop/wall-sconces?lights=2', 'Double sconces', shot('patra-double-sconce/champagne-ruffle-fireplace'), products.filter((p) => p.category === 'wall-sconces' && p.lights === 2)],
  ].filter(([, , , list]) => list.length || !ready)

  return (
    <>
      <DimmerHero />

      <section className="wrap kinds" aria-label="Shop by type">
        {kinds.map(([to, label, image, list]) => (
          <Link key={to} to={to} className="kind">
            <Photo src={image} sizes="(max-width: 700px) 80vw, 33vw" />
            <span className="kind__label">
              {label}
              {list.length > 0 && <small>{plural(list.reduce((n, p) => n + p.variants.length, 0), 'choice')}</small>}
            </span>
          </Link>
        ))}
      </section>

      {failed ? <LoadFailed /> : <PairingBoard />}

      <section className="mosaic">
        <Link to="/shop?glass=mosaic" className="mosaic__photo" aria-label="Shop mosaic glass">
          <Photo src={shot('mandala-double-sconce/flower-mosaic-living')} sizes="(max-width: 900px) 100vw, 55vw" />
        </Link>
        <div className="mosaic__text">
          <h2>Mosaic glass, chip by chip</h2>
          <p>Each shade is covered by hand with small pieces of colored glass, then grouted and polished. Switched off, it’s pattern. Switched on, it throws color on the wall.</p>
          <ul>
            {mosaics.map((g) => (
              <li key={g.id}>
                <Link to={`/glass/${g.id}`}>
                  <img src={g.swatch} alt="" width="96" height="96" loading="lazy" />
                  {g.name.replace(' Mosaic', '')}
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/shop?glass=mosaic" className="btn btn--light">
            Shop mosaic
          </Link>
        </div>
      </section>

      <section className="wrap section">
        <div className="section__head">
          <h2>Favorites from the workshop</h2>
          <Link to="/shop" className="link">
            See all lighting
          </Link>
        </div>
        <div className="grid grid--rail">{featured.length ? featured.map((p) => <ProductCard key={p.id} product={p} />) : !failed && <CardSkeletons n={4} />}</div>
      </section>

      <section className="section rooms" aria-labelledby="rooms-title">
        <div className="wrap section__head">
          <h2 id="rooms-title">See them in a room</h2>
        </div>
        <ul className="rooms__rail">
          {ROOMS.map((r) => (
            <li key={r.id}>
              <Link to={`/rooms/${r.id}`}>
                <Photo src={r.image} sizes="(max-width: 700px) 70vw, 360px" />
                <span>{r.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="wrap section sizing">
        <div>
          <h2>What size chandelier?</h2>
          <p>Type in your room and we’ll work out a good width.</p>
        </div>
        <SizeTool />
      </section>

      <section className="custom">
        <div className="wrap custom__in">
          <div className="custom__text">
            <h2>Need a different size, finish or quantity?</h2>
            <p>We make pieces to measure for homes, designers, hotels and restaurants. Send a drawing or a photo and we’ll reply within one business day.</p>
            <Link to="/custom" className="btn">
              Start a project
            </Link>
          </div>
          <Photo src={shot('patra-double-sconce/opal-cone-bathroom')} sizes="(max-width: 900px) 100vw, 50vw" />
        </div>
      </section>
    </>
  )
}
