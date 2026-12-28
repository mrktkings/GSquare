import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { CATEGORIES, sceneOf } from '../data/catalog.js'
import { configured, loadCatalogue } from '../lib/api.js'
import { salePrice, saleFromRow } from '../lib/sale.js'

// The products, glass library and settings, from the database so the admin can change them.
const CatalogContext = createContext(null)

// The product as shoppers see it. Every option carries its own price: the option's, or else the
// product's, with the discount taken off and the full price kept as `was`. A product with no price
// anywhere is sold by quote (`price` is null).
export function fromRow(row, sale = null) {
  const variants = [...(row.variants || [])]
    .sort((a, b) => a.position - b.position)
    .map((v) => {
      const full = v.price ?? row.price
      const price = salePrice(full, row, sale)
      const before = Math.max(row.compare_at || 0, full || 0)
      return { id: v.id, name: v.name, glass: v.glass, images: v.images || [], stock: v.stock, price, was: price != null && before > price ? before : null }
    })
  const priced = variants.filter((v) => v.price != null)
  const lowest = priced.length ? priced.reduce((a, b) => (b.price < a.price ? b : a)) : null
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    category: row.category,
    rooms: row.rooms || [],
    lights: row.lights,
    description: row.description,
    specs: row.specs || [],
    optionLabel: row.option_label,
    images: row.images || [],
    isNew: row.is_new,
    featured: row.featured,
    variants,
    price: lowest?.price ?? null,
    was: lowest?.was ?? null,
    varies: priced.some((v) => v.price !== lowest.price),
  }
}

// An option sells out at zero; stock that isn't counted (null) never does.
export const inStock = (variant) => variant.stock == null || variant.stock > 0
export const isSoldOut = (product) => !product.variants.some(inStock)

export const photosOf = (product, variant) => (variant?.images.length ? variant.images : product.images)

// The card photo, or the one taken in a room when that's what's being looked at.
export function photoOf(product, variant, room) {
  const photos = photosOf(product, variant)
  return (room && photos.find((src) => sceneOf(src).room === room)) || photos[0]
}

const NO_CONTACT = { email: 'support@gsquarehomedecor.com', phone: '', whatsapp: '', hours: '', instagram: '', facebook: '', tiktok: '', pinterest: '' }

function readSettings(row) {
  if (!row) return { announcement: '', announcementLink: '', sale: null, shippingFee: 0, freeFrom: null, contact: NO_CONTACT }
  return {
    announcement: row.announcement.trim(),
    announcementLink: row.announcement_link,
    sale: saleFromRow(row),
    shippingFee: row.shipping_fee,
    freeFrom: row.free_shipping_from,
    contact: {
      email: row.store_email,
      phone: row.phone,
      whatsapp: row.whatsapp,
      hours: row.hours,
      instagram: row.instagram,
      facebook: row.facebook,
      tiktok: row.tiktok,
      pinterest: row.pinterest,
    },
  }
}

// What this browser saw last time, so the next visit can show it at once.
const CACHE_KEY = 'g-square:catalogue:v1'
function readCache() {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY))
    return Array.isArray(saved?.products) && Array.isArray(saved?.glasses) ? saved : null
  } catch {
    return null
  }
}

export function CatalogProvider({ children }) {
  // Pages render straight away from what this browser saw last time (a first visit shows empty
  // cards), and the live catalogue replaces it when it arrives. `live` is false until then;
  // `failed` means it didn't arrive and there's nothing to show.
  const [state, setState] = useState(() => ({ data: readCache(), live: !configured, failed: !configured }))

  const load = useCallback(async (options) => {
    try {
      const data = await loadCatalogue(options)
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(data))
      } catch {
        // Storage full or blocked: the next visit just starts empty.
      }
      setState({ data, live: true, failed: false })
    } catch (error) {
      console.error('The catalogue didn’t load, so the saved one stays.', error)
      setState((s) => ({ ...s, live: true, failed: !s.data }))
    }
  }, [])

  useEffect(() => {
    if (configured) load()
  }, [load])

  // For when prices and stock must be right this minute: at checkout, and after a change in the admin.
  const reload = useCallback(() => load({ fresh: true }), [load])

  const value = useMemo(() => {
    const settings = readSettings(state.data?.settings)
    const products = (state.data?.products ?? []).map((row) => fromRow(row, settings.sale))
    const glasses = state.data?.glasses ?? []
    const live = new Set(products.map((p) => p.category))
    return {
      ready: state.live,
      failed: state.failed,
      settings,
      products,
      // Only the glass some light on sale comes in.
      glasses: glasses.filter((g) => products.some((p) => p.variants.some((v) => v.glass === g.id))),
      glassById: new Map(glasses.map((g) => [g.id, g])),
      categories: CATEGORIES.filter((c) => live.has(c.id)),
      bySlug: new Map(products.map((p) => [p.slug, p])),
      byVariant: new Map(products.flatMap((product) => product.variants.map((variant) => [variant.id, { product, variant }]))),
      reload,
    }
  }, [state, reload])

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}

export const useCatalog = () => useContext(CatalogContext)
