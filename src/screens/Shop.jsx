import { useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import LoadFailed from '../components/LoadFailed.jsx'
import ProductCard, { CardSkeletons } from '../components/ProductCard.jsx'
import { categoryOf, familyOf, GLASS_FAMILIES, roomOf, sceneOf } from '../data/catalog.js'
import usePageTitle from '../hooks/usePageTitle.js'
import { plural } from '../lib/format.js'
import { findPairings } from '../lib/search.js'
import { useCatalog } from '../store/CatalogContext.jsx'
import NotFound from './NotFound.jsx'

const LIGHTS = [
  ['1', 'Single'],
  ['2', 'Double'],
  ['5', '5 lights'],
]
const SORTS = [
  ['', 'Featured'],
  ['low', 'Price, low to high'],
  ['high', 'Price, high to low'],
  ['name', 'Name'],
]
const byPrice = (dir) => (a, b) => ((a.item.price ?? Infinity) - (b.item.price ?? Infinity)) * dir

// Every list of lights: all, a category, the sale, a room, one glass, or a search. When a glass is
// or room is chosen the cards are pairings (one per design and glass); otherwise one per design.
export default function Shop() {
  const { category, room, glass } = useParams()
  const [params, setParams] = useSearchParams()
  const { products, glasses, glassById, ready, failed, settings } = useCatalog()

  const query = (params.get('q') || '').trim()
  const family = familyOf(params.get('glass'))
  const lights = params.get('lights')
  const sort = params.get('sort') || ''
  const scene = params.get('view') === 'room'
  const oneGlass = glass && glassById.get(glass)
  const theRoom = room && roomOf(room)
  const theCategory = category && category !== 'sale' && categoryOf(category)
  const unknown = (room && !theRoom) || (category && category !== 'sale' && !theCategory) || (glass && ready && !failed && !oneGlass)

  const heading = query ? `Results for “${query}”` : theCategory ? theCategory.label : category === 'sale' ? 'Sale' : theRoom ? `Lights for ${theRoom.in}` : oneGlass ? oneGlass.name : 'All lighting'
  usePageTitle(unknown ? 'Page not found' : oneGlass ? `Lights in ${oneGlass.name}` : theRoom ? `${theRoom.label} lighting` : heading)

  const base = useMemo(() => {
    if (theCategory) return products.filter((p) => p.category === category)
    if (category === 'sale') return products.filter((p) => p.was)
    if (theRoom) return products.filter((p) => p.rooms.includes(room))
    return products
  }, [products, category, room, theCategory, theRoom])

  const cards = useMemo(() => {
    let list
    if (query) list = findPairings(base, glassById, query)
    else if (glass) list = base.flatMap((product) => product.variants.filter((v) => v.glass === glass).map((variant) => ({ product, variant })))
    else if (family && !theRoom) list = base.flatMap((product) => product.variants.filter((v) => glassById.get(v.glass)?.family === family.id).map((variant) => ({ product, variant })))
    else if (theRoom) {
      // Every pairing with a photo in this room, then the designs marked for it that have none.
      const shown = products.flatMap((product) => product.variants.filter((v) => v.images.some((src) => sceneOf(src).room === room)).map((variant) => ({ product, variant })))
      list = [...shown, ...base.filter((p) => !shown.some((c) => c.product === p)).map((product) => ({ product }))]
    } else list = base.map((product) => ({ product }))
    if ((query || theRoom) && family) list = list.filter((c) => (c.variant ? [c.variant] : c.product.variants).some((v) => glassById.get(v.glass)?.family === family.id))
    if (lights) list = list.filter((c) => String(c.product.lights) === lights)
    list = list.map((c) => ({ ...c, item: c.variant ?? c.product }))
    if (sort === 'low') list.sort(byPrice(1))
    if (sort === 'high') list.sort((a, b) => (b.item.price ?? -1) - (a.item.price ?? -1))
    if (sort === 'name') list.sort((a, b) => a.product.title.localeCompare(b.product.title))
    return list
  }, [products, base, query, glass, room, theRoom, family, lights, sort, glassById])

  if (unknown) return <NotFound />

  const set = (key, value) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true, preventScrollReset: true },
    )

  const families = GLASS_FAMILIES.filter((f) => base.some((p) => p.variants.some((v) => glassById.get(v.glass)?.family === f.id)))
  const counts = LIGHTS.filter(([n]) => base.some((p) => String(p.lights) === n))
  const filtered = !!(family || lights)
  const about = query
    ? null
    : theCategory
      ? theCategory.about
      : category === 'sale'
        ? settings.sale && `${settings.sale.percent}% off these lights. The prices below already include it.`
        : theRoom
          ? `Each one photographed in ${theRoom.in}.`
          : oneGlass
            ? oneGlass.description
            : 'Every design, in every glass it comes in.'

  return (
    <div className="wrap shop">
      <div className={`shop__head${oneGlass ? ' shop__head--glass' : ''}`}>
        {oneGlass?.swatch && <img src={oneGlass.swatch} alt="" width="160" height="160" />}
        <div>
          {oneGlass && (
            <Link to="/glass" className="link">
              Glass library
            </Link>
          )}
          <h1>{heading}</h1>
          {about && <p>{about}</p>}
        </div>
      </div>

      <div className="filters">
        <div className="filters__chips">
          {!glass &&
            families.length > 1 &&
            families.map((f) => (
              <button key={f.id} type="button" className="chip" aria-pressed={family === f} onClick={() => set('glass', family === f ? '' : f.id)}>
                <img src={glasses.find((g) => g.family === f.id)?.swatch} alt="" width="28" height="28" />
                {f.label}
              </button>
            ))}
          {counts.length > 1 &&
            counts.map(([n, label]) => (
              <button key={n} type="button" className="chip" aria-pressed={lights === n} onClick={() => set('lights', lights === n ? '' : n)}>
                {label}
              </button>
            ))}
          {filtered && (
            <button
              type="button"
              className="link"
              onClick={() => {
                const next = new URLSearchParams(params)
                next.delete('glass')
                next.delete('lights')
                setParams(next, { replace: true, preventScrollReset: true })
              }}
            >
              Clear
            </button>
          )}
        </div>
        <div className="filters__right">
          <span className="filters__count" role="status">
            {ready || products.length ? plural(cards.length, cards.some((c) => c.variant) ? 'pairing' : 'design') : ''}
          </span>
          {!theRoom && (
            <div className="seg" role="group" aria-label="Photos">
              <button type="button" aria-pressed={!scene} onClick={() => set('view', '')}>
                On white
              </button>
              <button type="button" aria-pressed={scene} onClick={() => set('view', 'room')}>
                In a room
              </button>
            </div>
          )}
          <label className="select">
            <span className="sr-only">Sort by</span>
            <select value={sort} onChange={(e) => set('sort', e.target.value)}>
              {SORTS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {failed ? (
        <LoadFailed />
      ) : !products.length && !ready ? (
        <div className="grid">
          <CardSkeletons />
        </div>
      ) : cards.length ? (
        <div className="grid">
          {cards.map(({ product, variant }) => (
            <ProductCard key={variant?.id ?? product.id} product={product} only={variant} room={theRoom?.id} scene={scene} />
          ))}
        </div>
      ) : (
        <div className="empty">
          <h2>{category === 'sale' ? 'Nothing is on sale right now' : query ? 'No lights match that' : 'Nothing here yet'}</h2>
          <p>{query ? 'Try fewer words, a glass like “amber”, or a room.' : filtered ? 'Clear the filters to see more.' : 'Have a look at the whole range instead.'}</p>
          <Link to="/shop" className="btn">
            See all lighting
          </Link>
        </div>
      )}
    </div>
  )
}
