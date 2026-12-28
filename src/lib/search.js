import { categoryOf, familyOf, roomOf } from '../data/catalog.js'

// Every word typed must appear somewhere: in the design's name, its glass, kind, rooms or text.
// Answers design-and-glass pairings, best first; a search that only names a design gives one row.
export function findPairings(products, glassById, text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w))
  if (!words.length) return []
  const found = []
  for (const product of products) {
    const about = [product.title, categoryOf(product.category)?.label, product.description, ...product.rooms.map((r) => roomOf(r)?.label), product.lights === 1 && 'single', product.lights === 2 && 'double pair']
      .join(' ')
      .toLowerCase()
    const title = product.title.toLowerCase()
    for (const variant of product.variants) {
      const glass = glassById.get(variant.glass)
      const looks = `${variant.name ?? ''} ${glass ? `${familyOf(glass.family)?.label} ${glass.description}` : ''}`.toLowerCase()
      const inAbout = words.every((w) => about.includes(w))
      if (!inAbout && !words.every((w) => about.includes(w) || looks.includes(w))) continue
      const score = words.reduce((n, w) => n + (title.includes(w) ? 3 : 0) + ((variant.name ?? '').toLowerCase().includes(w) ? 2 : 0) + (looks.includes(w) ? 1 : 0), 0)
      found.push({ product, variant, score })
      if (inAbout && !words.some((w) => looks.includes(w))) break
    }
  }
  return found.sort((a, b) => b.score - a.score)
}
