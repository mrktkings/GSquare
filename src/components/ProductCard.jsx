import { useState } from 'react'
import { Link } from 'react-router'
import { inStock, isSoldOut, photoOf, photosOf, useCatalog } from '../store/CatalogContext.jsx'
import { useStore } from '../store/StoreContext.jsx'
import { isCutout } from '../data/catalog.js'
import { plural } from '../lib/format.js'
import { HeartIcon } from './Icons.jsx'
import Photo from './Photo.jsx'
import Price from './Price.jsx'

const SWATCHES = 6

export const productLink = (product, variant) =>
  `/products/${product.slug}${variant?.glass && variant !== product.variants[0] ? `?glass=${variant.glass}` : ''}`

// A design, with its glasses to try on the spot. With `only`, the card is for that one glass.
// `room` shows the photo taken in that room, and `scene` shows any room instead of the cutout.
export default function ProductCard({ product, only, room, scene, sizes }) {
  const { glassById } = useCatalog()
  const { isWished, toggleWish } = useStore()
  const [picked, setPicked] = useState(null)
  const variant = only ?? product.variants.find((v) => v.id === picked) ?? product.variants[0]
  const photos = photosOf(product, variant)
  const first = room ? photoOf(product, variant, room) : scene ? (photos.find((p) => !isCutout(p)) ?? photos[0]) : photos[0]
  const second = photos.find((p) => p !== first)
  const glass = glassById.get(variant?.glass)
  const soldOut = only ? !inStock(only) : isSoldOut(product)
  const name = only?.name ? `${product.title}, ${only.name}` : product.title
  const wished = isWished(variant?.id)
  const more = product.variants.length - SWATCHES

  return (
    <article className={`card${isCutout(first) ? '' : ' card--scene'}`}>
      <div className="card__stage">
        <Link to={productLink(product, variant)} className="card__photo" aria-label={name}>
          <Photo src={first} sizes={sizes} />
          {second && <Photo src={second} sizes={sizes} className="card__second" />}
        </Link>
        {soldOut ? <span className="tag">Sold out</span> : variant?.was ? <span className="tag tag--sale">Sale</span> : product.isNew ? <span className="tag">New</span> : null}
        {variant && (
          <button type="button" className={`wish${wished ? ' is-on' : ''}`} aria-pressed={wished} aria-label={`Save ${name} to wishlist`} onClick={() => toggleWish(variant.id)}>
            <HeartIcon size={20} />
          </button>
        )}
      </div>
      <div className="card__text">
        <h3>
          <Link to={productLink(product, variant)}>{product.title}</Link>
        </h3>
        <Price item={only ?? product} from={!only && product.varies} />
        {only ? (
          <p className="card__glass">{only.name}</p>
        ) : (
          product.variants.length > 1 && (
            <div className="card__swatches" role="group" aria-label={`${product.optionLabel} for ${product.title}`}>
              {product.variants.slice(0, SWATCHES).map((v) => (
                <button key={v.id} type="button" className={`dot${v === variant ? ' is-on' : ''}`} aria-pressed={v === variant} aria-label={v.name} title={v.name} onClick={() => setPicked(v.id)}>
                  <img src={glassById.get(v.glass)?.swatch || photosOf(product, v)[0]} alt="" width="64" height="64" loading="lazy" />
                </button>
              ))}
              {more > 0 && (
                <Link to={productLink(product, variant)} className="card__more" aria-label={`${plural(more, 'more glass', 'more glasses')} for ${product.title}`}>
                  +{more}
                </Link>
              )}
            </div>
          )
        )}
        {!only && glass && product.variants.length > 1 && <p className="card__glass">{glass.name}</p>}
      </div>
    </article>
  )
}

export function CardSkeletons({ n = 8 }) {
  return Array.from({ length: n }, (_, i) => (
    <div key={i} className="card card--empty" aria-hidden="true">
      <div className="card__stage" />
      <span />
      <span />
    </div>
  ))
}
