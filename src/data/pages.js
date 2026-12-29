// The public pages and what each says about itself in Google and link previews. They're
// built ahead of time (astro.config.mjs), so they open at once; every other address is
// answered by src/pages/. A page added to src/App.jsx needs a line here too.
import { CATEGORIES, ROOMS } from './catalog.js'
import { POLICIES } from './policies.js'

export const NAME = 'G Square Home Decor'
export const HOME_TITLE = `${NAME} · Antique brass lighting`
export const DESCRIPTION =
  'Antique brass chandeliers and wall sconces, handcrafted in India. Choose the brass, then the glass: mosaic, amber, cut or frosted. Free shipping in the US.'

export const fullTitle = (title) => (title ? `${title} · ${NAME}` : HOME_TITLE)

// `sitemap: false`: nothing on it for Google. `category`: left out of the sitemap while empty.
/** @type {{ path: string, title: string, description: string, category?: string, sitemap?: boolean }[]} */
export const PAGES = [
  { path: '/', title: '', description: DESCRIPTION },
  { path: '/shop', title: 'All lighting', description: 'Every G Square chandelier and wall sconce, with the glass each one comes in.' },
  ...CATEGORIES.map((c) => ({ path: `/shop/${c.id}`, title: c.label, description: c.about, category: c.id })),
  { path: '/shop/sale', title: 'Sale', description: 'Brass lighting at a reduced price.', sitemap: false },
  ...ROOMS.map((r) => ({ path: `/rooms/${r.id}`, title: `${r.label} lighting`, description: `Antique brass lights shown in ${r.in}.` })),
  { path: '/glass', title: 'The glass library', description: 'Every glass we make shades in: mosaic, amber, cut, fluted, opal and frosted. See which lights come in each.' },
  { path: '/size-guide', title: 'Size and height guide', description: 'Work out the right chandelier width for your room, and how high to hang it.' },
  { path: '/custom', title: 'Custom and trade', description: 'Made-to-measure brass lighting for homes, designers, hotels and restaurants. Send your drawings and photos.' },
  { path: '/about', title: 'About', description: 'Who makes G Square lighting, and what we care about.' },
  { path: '/craftsmanship', title: 'Craftsmanship', description: 'How the brass is cast and finished, and how a mosaic shade is made.' },
  { path: '/faq', title: 'Questions and answers', description: 'Shipping, wiring, installation, finishes and care.' },
  { path: '/contact', title: 'Contact', description: 'Ask about a light, an order or a quote. We reply within one business day.' },
  ...POLICIES.map((p) => ({ path: `/policies/${p.slug}`, title: p.title, description: `${p.title} at ${NAME}.` })),
  { path: '/wishlist', title: 'Wishlist', description: DESCRIPTION, sitemap: false },
  { path: '/account', title: 'Your account', description: 'Log in to see your orders, saved address and wishlist.', sitemap: false },
  { path: '/track', title: 'Track an order', description: 'Find your G Square order and follow its delivery.', sitemap: false },
]
