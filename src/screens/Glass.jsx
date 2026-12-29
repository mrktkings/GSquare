import { Link } from 'react-router'
import LoadFailed from '../components/LoadFailed.jsx'
import { GLASS_FAMILIES } from '../data/catalog.js'
import usePageTitle from '../hooks/usePageTitle.js'
import { useCatalog } from '../store/CatalogContext.jsx'

export default function Glass() {
  usePageTitle('The glass library')
  const { glasses, failed } = useCatalog()

  return (
    <div className="wrap glasses">
      <div className="page-head">
        <h1>The glass library</h1>
      </div>
      {failed && <LoadFailed />}
      {GLASS_FAMILIES.map((f) => {
        const list = glasses.filter((g) => g.family === f.id)
        if (!list.length) return null
        return (
          <section key={f.id} className="glasses__family" aria-labelledby={`family-${f.id}`}>
            <h2 id={`family-${f.id}`}>{f.label}</h2>
            <ul>
              {list.map((g) => (
                <li key={g.id}>
                  <Link to={`/glass/${g.id}`}>
                    <img src={g.swatch} alt="" width="320" height="320" loading="lazy" />
                    <strong>{g.name}</strong>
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
