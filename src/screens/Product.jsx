import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Quantity } from '../components/CartDrawer.jsx'
import { CloseIcon, HeartIcon, RoomIcon, RulerIcon, TruckIcon } from '../components/Icons.jsx'
import LoadFailed from '../components/LoadFailed.jsx'
import Photo, { thumb } from '../components/Photo.jsx'
import Price from '../components/Price.jsx'
import ProductCard from '../components/ProductCard.jsx'
import QuoteForm from '../components/QuoteForm.jsx'
import { categoryOf, sceneOf } from '../data/catalog.js'
import useModal from '../hooks/useModal.js'
import usePageTitle from '../hooks/usePageTitle.js'
import { usd } from '../lib/format.js'
import { trackProductView } from '../lib/pixel.js'
import { clearProductMeta, productMeta, showProductMeta } from '../lib/productMeta.js'
import { inStock, photosOf, useCatalog } from '../store/CatalogContext.jsx'
import { MAX_QTY, useStore } from '../store/StoreContext.jsx'
import NotFound from './NotFound.jsx'

// "See it in your room" (src/placement/), when it's part of the site. available.js says which
// pairings it can place; the viewer itself is only downloaded when the button is pressed.
const viewer = Object.values(import.meta.glob('../placement/Placement.jsx'))[0]
const { canPlace } = Object.values(import.meta.glob('../placement/available.js', { eager: true }))[0] ?? {}
const Placement = viewer && lazy(viewer)

export default function Product() {
  const { slug } = useParams()
  const { bySlug, ready, failed } = useCatalog()
  const product = bySlug.get(slug)
  if (product) return <Details key={slug} product={product} />
  if (failed) return <LoadFailed />
  return ready ? <NotFound /> : <div className="page-wait" />
}

function Details({ product }) {
  const { products, glassById, settings } = useCatalog()
  const { addToCart, isWished, toggleWish } = useStore()
  const [params, setParams] = useSearchParams()
  const [qty, setQty] = useState(1)
  const [placing, setPlacing] = useState(false)
  const navigate = useNavigate()

  const asked = params.get('glass')
  const variant = product.variants.find((v) => (v.glass ?? v.id) === asked) ?? product.variants.find(inStock) ?? product.variants[0]
  const photos = photosOf(product, variant)
  const glass = glassById.get(variant.glass)
  const name = variant.name ? `${product.title} in ${variant.name}` : product.title
  const category = categoryOf(product.category)
  const available = inStock(variant)
  const max = Math.min(MAX_QTY, variant.stock ?? MAX_QTY)
  const wished = isWished(variant.id)
  const placeable = Placement && canPlace?.(product.slug, variant.glass)
  const sameGlass = glass ? products.filter((p) => p !== product).flatMap((p) => p.variants.filter((v) => v.glass === glass.id).map((v) => ({ product: p, variant: v }))) : []
  const others = products.filter((p) => p !== product && p.category === product.category).slice(0, 4)

  usePageTitle(name)
  useEffect(() => {
    trackProductView(product)
    showProductMeta(
      productMeta({ ...product, highest: null, option: variant.name, images: photos, inStock: product.variants.some(inStock) }, window.location.origin),
    )
    return clearProductMeta
    // Once per product and option.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id, variant.id])
  useEffect(() => setQty((n) => Math.max(1, Math.min(n, max))), [max])

  const shipping = settings.shippingFee ? `US shipping ${usd(settings.shippingFee)}${settings.freeFrom ? `, free from ${usd(settings.freeFrom)}` : ''}` : 'Free shipping in the United States'

  return (
    <>
      <div className="wrap product">
        <nav className="crumbs" aria-label="You are here">
          <Link to="/shop">Lighting</Link>
          {category && <Link to={`/shop/${category.id}`}>{category.label}</Link>}
          <span aria-current="page">{product.title}</span>
        </nav>

        <Gallery key={variant.id} photos={photos} name={name} />

        <div className="buy">
          <div className="buy__in">
            <h1>{product.title}</h1>
            <Price item={variant} />
            {product.description && <p className="buy__about">{product.description}</p>}

            {product.variants.length > 1 && (
              <fieldset className="options">
                <legend>
                  {product.optionLabel}: <strong>{variant.name}</strong>
                </legend>
                <div className="options__list">
                  {product.variants.map((v) => (
                    <label key={v.id} className={`swatch swatch--big${inStock(v) ? '' : ' is-out'}`} title={inStock(v) ? v.name : `${v.name}, sold out`}>
                      <input
                        type="radio"
                        name="option"
                        checked={v === variant}
                        onChange={() =>
                          setParams(
                            (now) => {
                              const next = new URLSearchParams(now)
                              next.set('glass', v.glass ?? v.id)
                              return next
                            },
                            { replace: true, preventScrollReset: true },
                          )
                        }
                        aria-label={inStock(v) ? v.name : `${v.name}, sold out`}
                      />
                      <img src={glassById.get(v.glass)?.swatch || thumb(photosOf(product, v)[0])} alt="" width="80" height="80" />
                    </label>
                  ))}
                </div>
                {glass?.description && <p className="soft">{glass.description}</p>}
              </fieldset>
            )}

            {variant.price == null ? (
              <QuoteForm about={name} />
            ) : available ? (
              <>
                {variant.stock != null && variant.stock <= 5 && <p className="buy__few">Only {variant.stock} left</p>}
                <div className="buy__row">
                  <Quantity value={qty} max={max} label="Quantity" onChange={(n) => setQty(Math.max(1, n))} />
                  <button type="button" className="btn btn--wide" onClick={() => addToCart(variant.id, qty)}>
                    Add to cart
                  </button>
                  <button type="button" className={`icon-btn icon-btn--line${wished ? ' is-on' : ''}`} aria-pressed={wished} aria-label={`Save ${name} to wishlist`} onClick={() => toggleWish(variant.id)}>
                    <HeartIcon />
                  </button>
                </div>
              </>
            ) : (
              <div className="buy__out">
                <p>
                  <strong>Sold out in this glass.</strong> Choose another, or ask us when it’s back.
                </p>
                <QuoteForm about={name} topic="general" label="Ask about this glass" start={`Please tell me when the ${name} is back.`} />
              </div>
            )}

            {placeable && (
              <button type="button" className="btn btn--line btn--wide buy__place" onClick={() => setPlacing(true)}>
                <RoomIcon /> See it in your room
              </button>
            )}

            <ul className="facts">
              <li>
                <TruckIcon /> {shipping}
              </li>
              {product.category === 'chandeliers' && (
                <li>
                  <RulerIcon />
                  <Link to="/size-guide">Check the size for your room</Link>
                </li>
              )}
            </ul>

            <div className="folds">
              {product.specs.length > 0 && (
                <details open>
                  <summary>Details</summary>
                  <dl className="specs">
                    {variant.name && product.variants.length > 1 && (
                      <div>
                        <dt>{product.optionLabel}</dt>
                        <dd>{variant.name}</dd>
                      </div>
                    )}
                    {product.specs.map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}
              <details>
                <summary>Made by hand</summary>
                <p>The brass is cast, joined and finished by hand, and so is the glass. Yours will differ a little from the photos in color and pattern.</p>
              </details>
              <details>
                <summary>Installing and care</summary>
                <p>A licensed electrician should install it on a standard US junction box. To clean, switch it off and let it cool, then wipe with a soft dry cloth. Brass polish takes the antique finish off, so don’t use it.</p>
              </details>
              <details>
                <summary>Shipping and returns</summary>
                <p>
                  We ship by standard ground service across the US. Check the box when it arrives and write any damage on the delivery receipt. <Link to="/policies/shipping">Shipping</Link> and <Link to="/policies/returns">returns</Link> in full.
                </p>
              </details>
            </div>
          </div>
        </div>
      </div>

      {sameGlass.length > 0 && (
        <section className="wrap section">
          <div className="section__head">
            <h2>Other designs in {glass.name}</h2>
            <Link to={`/glass/${glass.id}`} className="link">
              See them all
            </Link>
          </div>
          <div className="grid grid--rail">
            {sameGlass.slice(0, 4).map((p) => (
              <ProductCard key={p.variant.id} product={p.product} only={p.variant} />
            ))}
          </div>
        </section>
      )}
      {sameGlass.length === 0 && others.length > 0 && (
        <section className="wrap section">
          <div className="section__head">
            <h2>You might also like</h2>
          </div>
          <div className="grid grid--rail">
            {others.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {placing && (
        <Suspense fallback={<div className="overlay overlay--wait" role="status">Opening your room…</div>}>
          <Placement
            product={product}
            glassId={variant.glass}
            onClose={() => setPlacing(false)}
            onChoose={({ slug, glassId }) => {
              setPlacing(false)
              navigate(`/products/${slug}${glassId ? `?glass=${glassId}` : ''}`)
            }}
          />
        </Suspense>
      )}
    </>
  )
}

function Gallery({ photos, name }) {
  const [at, setAt] = useState(0)
  const [zoom, setZoom] = useState(false)
  const rail = useRef(null)
  const alt = (src) => `${name}${sceneOf(src).says ? `, ${sceneOf(src).says}` : ''}`
  const go = (i) => {
    setAt(i)
    rail.current?.scrollTo({ left: rail.current.clientWidth * i, behavior: 'smooth' })
  }
  if (!photos.length) return <div className="gallery" />

  return (
    <div className="gallery">
      {/* Swiped one at a time on a phone; all laid out on a computer (shop.css). */}
      <div className="gallery__rail" ref={rail} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {photos.map((src, i) => (
          <button key={src} type="button" className="gallery__photo" aria-label={`Enlarge: ${alt(src)}`} onClick={() => { setAt(i); setZoom(true) }}>
            <Photo src={src} alt="" eager={i === 0} sizes={i === 0 ? '(max-width: 1000px) 100vw, 58vw' : '(max-width: 1000px) 100vw, 29vw'} />
          </button>
        ))}
      </div>
      {photos.length > 1 && (
        <div className="gallery__thumbs">
          {photos.map((src, i) => (
            <button key={src} type="button" aria-label={`Photo ${i + 1}: ${alt(src)}`} aria-current={i === at} onClick={() => go(i)}>
              <img src={thumb(src)} alt="" width="96" height="96" />
            </button>
          ))}
        </div>
      )}
      {zoom && <Zoom photos={photos} at={at} alt={alt} onMove={go} onClose={() => setZoom(false)} />}
    </div>
  )
}

function Zoom({ photos, at, alt, onMove, onClose }) {
  const step = (n) => onMove((at + n + photos.length) % photos.length)
  const ref = useModal(onClose, (e) => {
    if (e.key === 'ArrowRight') step(1)
    if (e.key === 'ArrowLeft') step(-1)
  })
  return (
    <div className="zoom" role="dialog" aria-modal="true" aria-label="Photos" ref={ref} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <img src={photos[at]} alt={alt(photos[at])} />
      <button type="button" className="icon-btn zoom__close" aria-label="Close" onClick={onClose}>
        <CloseIcon />
      </button>
      {photos.length > 1 && (
        <div className="zoom__steps">
          <button type="button" className="btn btn--ghost" onClick={() => step(-1)}>
            Previous
          </button>
          <span aria-live="polite">
            {at + 1} of {photos.length}
          </span>
          <button type="button" className="btn btn--ghost" onClick={() => step(1)}>
            Next
          </button>
        </div>
      )}
    </div>
  )
}
