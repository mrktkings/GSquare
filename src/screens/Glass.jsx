import { Link } from 'react-router'
import LoadFailed from '../components/LoadFailed.jsx'
import { GLASS_FAMILIES } from '../data/catalog.js'
import usePageTitle from '../hooks/usePageTitle.js'
import { plural } from '../lib/format.js'
import { useCatalog } from '../store/CatalogContext.jsx'

export default function Glass() {
  usePageTitle('The glass library')
  const { glasses, products, failed } = useCatalog()
  const designs = (id) => products.filter((p) => p.variants.some((v) => v.glass === id)).length

  return (
    <div className="wrap glasses">
      <div className="page-head">
        <h1>The glass library</h1>
        <p>Every glass we make shades in. Pick one to see the lights it comes with.</p>
      </div>
      {failed && <LoadFailed />}
      {GLASS_FAMILIES.map((f) => {
        const list = glasses.filter((g) => g.family === f.id)
        if (!list.length) return null
        return (
          <section key={f.id} className="glasses__family" aria-labelledby={`family-${f.id}`}>
            <div className="glasses__about">
              <h2 id={`family-${f.id}`}>{f.label}</h2>
              <p>{f.about}</p>
            </div>
            <ul>
              {list.map((g) => (
                <li key={g.id}>
                  <Link to={`/glass/${g.id}`}>
                    <img src={g.swatch} alt="" width="320" height="320" loading="lazy" />
                    <strong>{g.name}</strong>
                    <span>{plural(designs(g.id), 'design')}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
