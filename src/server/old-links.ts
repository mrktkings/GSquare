// Addresses of the previous website (WooCommerce) → their pages here, so links in Google results,
// posts and old emails keep working.
import { CATEGORIES } from '../data/catalog.js'

type Link = { to: string; status: 301 | 302 }

// Every old address, for astro.config.mjs to send to old-link.ts. /shop, /about, /craftsmanship,
// /faq, /contact and /checkout have the same address here.
export const OLD_ADDRESSES = [
  '/product/[...rest]',
  '/product-category/[...rest]',
  '/custom-orders-and-b2b',
  '/my-account/[...rest]',
  '/cart',
  '/privacy-policy',
  '/refund_returns',
]

// Where an old address goes now, or null for one that isn't old.
export function oldLink(pathname: string): Link | null {
  const parts = pathname.split('/').filter(Boolean)
  switch (parts[0]) {
    case 'product':
      return parts[1] ? { to: `/products/${encodeURIComponent(parts[1])}`, status: 301 } : { to: '/shop', status: 301 }
    case 'product-category': {
      const known = CATEGORIES.some((c) => c.id === parts[1])
      return { to: known ? `/shop/${parts[1]}` : '/shop', status: 301 }
    }
    case 'custom-orders-and-b2b':
      return { to: '/custom', status: 301 }
    case 'my-account':
      return { to: '/account', status: 302 }
    case 'cart':
      return { to: '/shop', status: 302 }
    case 'privacy-policy':
      return { to: '/policies/privacy', status: 301 }
    case 'refund_returns':
      return { to: '/policies/returns', status: 301 }
  }
  return null
}

// The previous website's eight products. While one is switched off in the admin, its old address
// opens its category instead of "not found".
const EARLIER: Record<string, string> = {
  'aurelia-brass-chandelier': '/shop/chandeliers',
  'nocturne-tiered-chandelier': '/shop/chandeliers',
  'solenne-brass-pendant': '/shop',
  'orison-linear-pendant': '/shop',
  'vesper-brass-sconce': '/shop/wall-sconces',
  'aster-double-sconce': '/shop/wall-sconces',
  'hearthline-outdoor-lantern': '/shop',
  'gatehouse-garden-lantern': '/shop',
}
export const earlierProduct = (slug: string): string | null => (Object.hasOwn(EARLIER, slug) ? EARLIER[slug] : null)
