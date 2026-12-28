import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { GLASS_FAMILIES, isCutout, sceneOf } from '../data/catalog.js'
import { inStock, photoOf, photosOf, useCatalog } from '../store/CatalogContext.jsx'
import { useStore } from '../store/StoreContext.jsx'
import { ArrowIcon } from './Icons.jsx'
import Photo, { thumb } from './Photo.jsx'
import Price from './Price.jsx'
import { productLink } from './ProductCard.jsx'

// The three ways to look at a pairing, and which of its photos each one shows.
const VIEWS = [
  ['cutout', 'On white', (src) => isCutout(src)],
  ['room', 'In a room', (src) => !!sceneOf(src).room],
  ['detail', 'Up close', (src) => sceneOf(src).says === 'close up'],
]

// Pick a brass design, then a glass. Every pairing shown is one the shop makes.
export default function PairingBoard() {
  const { products, glassById } = useCatalog()
  const { addToCart } = useStore()
  const designs = products.filter((p) => p.variants.some((v) => v.glass))
  const [productId, setProductId] = useState(null)
  const [glassId, setGlassId] = useState(null)
  const [view, setView] = useState('cutout')
  const rail = useRef(null)

  const product = designs.find((p) => p.id === productId) ?? designs[0]
  const variant = product?.variants.find((v) => v.glass === glassId) ?? product?.variants[0]

  // Keeps the chosen design in sight in its rail, without moving the page.
  useEffect(() => {
    const el = rail.current?.querySelector('[aria-checked="true"]')
    if (!el || productId == null) return
    const box = rail.current
    box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2, top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' })
  }, [productId])

  if (!product) return null
  const photos = photosOf(product, variant)
  const views = VIEWS.filter(([, , fits]) => photos.some(fits))
  const now = views.find(([id]) => id === view) ?? views[0]
  const photo = (now && photos.find(now[2])) ?? photos[0]
  const glass = glassById.get(variant.glass)
  const families = GLASS_FAMILIES.map((f) => ({ ...f, options: product.variants.filter((v) => glassById.get(v.glass)?.family === f.id) })).filter((f) => f.options.length)

  // Arrow keys move along either list, as in any set of choices.
  const onKeys = (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const all = [...e.currentTarget.querySelectorAll('[role="radio"]')]
    const next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length]
    next.focus({ preventScroll: true })
    next.click()
  }

  return (
    <section className="pair" id="pair" aria-labelledby="pair-title">
      <div className="wrap">
        <div className="pair__head">
          <h2 id="pair-title">Pair the brass with the glass</h2>
          <p>Pick a design, then try each glass it comes in.</p>
        </div>
        <div className="pair__board">
          <div className="pair__brass" role="radiogroup" aria-label="Brass design" ref={rail} onKeyDown={onKeys}>
            {designs.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={p === product}
                tabIndex={p === product ? 0 : -1}
                onClick={() => {
                  setProductId(p.id)
                  // The same glass on the new design, if it comes in it.
                  setGlassId(p.variants.some((v) => v.glass === variant.glass) ? variant.glass : null)
                }}
              >
                <img src={thumb(photoOf(p, p.variants.find((v) => isCutout(v.images[0])) ?? p.variants[0]))} alt="" width="120" height="120" loading="lazy" />
                <span>{p.title}</span>
              </button>
            ))}
          </div>

          <div className="pair__stage">
            <Photo key={photo} src={photo} alt={`${product.title} in ${variant.name}`} sizes="(max-width: 900px) 100vw, 44vw" />
            <div className="seg" role="group" aria-label="Photo">
              {views.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={id === now[0]} onClick={() => setView(id)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="pair__glass">
            <div aria-live="polite">
              <h3>{product.title}</h3>
              <p className="pair__chosen">in {variant.name}</p>
            </div>
            <Price item={variant} />
            <div role="radiogroup" aria-label={`Glass for ${product.title}`} onKeyDown={onKeys}>
              {families.map((f) => (
                <div key={f.id} className="pair__family">
                  <h4>{f.label}</h4>
                  <div className="pair__swatches">
                    {f.options.map((v) => (
                      <button key={v.id} type="button" role="radio" className="swatch" aria-checked={v === variant} aria-label={v.name} title={v.name} tabIndex={v === variant ? 0 : -1} onClick={() => setGlassId(v.glass)}>
                        <img src={glassById.get(v.glass)?.swatch || v.images[0]} alt="" width="80" height="80" loading="lazy" />
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {glass?.description && <p className="soft">{glass.description}</p>}
            <div className="pair__actions">
              {variant.price != null && inStock(variant) && (
                <button type="button" className="btn" onClick={() => addToCart(variant.id)}>
                  Add to cart
                </button>
              )}
              <Link to={productLink(product, variant)} className={variant.price != null && inStock(variant) ? 'btn btn--line' : 'btn'}>
                See details <ArrowIcon size={18} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
