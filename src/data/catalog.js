// The fixed lists behind the shop: categories, rooms and kinds of glass. The products, the glass
// library, prices and offers are in the database and edited in the admin.

export const CATEGORIES = [
  { id: 'chandeliers', label: 'Chandeliers', one: 'Chandelier', about: 'Cast brass chandeliers with your choice of glass.' },
  { id: 'wall-sconces', label: 'Wall sconces', one: 'Wall sconce', about: 'Single and double sconces in antique brass, each made with several kinds of glass.' },
  { id: 'pendant-lights', label: 'Pendant lights', one: 'Pendant light', about: 'Hanging lights for kitchens, counters and corners.' },
  { id: 'outdoor-lighting', label: 'Outdoor lighting', one: 'Outdoor light', about: 'Lanterns for porches, gates and garden walls.' },
]
export const categoryOf = (id) => CATEGORIES.find((c) => c.id === id)

const shot = (path) => `/media/products/${path}.webp`

export const ROOMS = [
  { id: 'living', label: 'Living room', in: 'the living room', image: shot('hansa-double-sconce/lagoon-mosaic-living') },
  { id: 'dining', label: 'Dining room', in: 'the dining room', image: shot('lata-chandelier/opal-bell-dining') },
  { id: 'bedroom', label: 'Bedroom', in: 'the bedroom', image: shot('jali-sconce/ember-mosaic-bedroom') },
  { id: 'foyer', label: 'Foyer', in: 'the foyer', image: shot('lata-chandelier/flower-mosaic-foyer') },
  { id: 'hallway', label: 'Hallway', in: 'the hallway', image: shot('patra-double-sconce/champagne-ruffle-stone-hall') },
  { id: 'library', label: 'Library', in: 'the library', image: shot('jali-candle-sconce/smoke-diamond-cut-library') },
  { id: 'bathroom', label: 'Bathroom', in: 'the bathroom', image: shot('patra-double-sconce/opal-cone-bathroom') },
]
export const roomOf = (id) => ROOMS.find((r) => r.id === id)

export const GLASS_FAMILIES = [
  { id: 'mosaic', label: 'Mosaic', about: 'Chips of colored glass set by hand in grout. Lit, they throw color on the wall.' },
  { id: 'amber', label: 'Amber', about: 'Pressed glass in a warm gold tint.' },
  { id: 'clear', label: 'Clear and smoke', about: 'Cut and fluted glass that shows the bulb and sparkles.' },
  { id: 'white', label: 'White and frosted', about: 'Opal and frosted glass for a soft, even light.' },
]
export const familyOf = (id) => GLASS_FAMILIES.find((f) => f.id === id)

// What each product photo shows, from the end of its file name (jali-sconce/ember-mosaic-library.webp).
// `room` lets a room's page show every light in that room. Photos uploaded in the admin have none.
const SCENES = {
  cutout: { says: 'on white' },
  detail: { says: 'close up' },
  'detail-2': { says: 'close up' },
  living: { says: 'in a living room', room: 'living' },
  fireplace: { says: 'either side of a fireplace', room: 'living' },
  garden: { says: 'by a garden window', room: 'living' },
  dining: { says: 'in a dining room', room: 'dining' },
  sideboard: { says: 'above a sideboard', room: 'dining' },
  bedroom: { says: 'either side of a bed', room: 'bedroom' },
  bedside: { says: 'beside a bed', room: 'bedroom' },
  foyer: { says: 'in a foyer', room: 'foyer' },
  hallway: { says: 'in a hallway', room: 'hallway' },
  'stone-hall': { says: 'in a stone hallway', room: 'hallway' },
  library: { says: 'in a library', room: 'library' },
  bathroom: { says: 'by a bathroom mirror', room: 'bathroom' },
}
const SCENE = new RegExp(`-(${Object.keys(SCENES).sort((a, b) => b.length - a.length).join('|')})\\.webp$`)
export const sceneOf = (src) => SCENES[SCENE.exec(src || '')?.[1]] ?? {}
export const isCutout = (src) => /-cutout\.webp$/.test(src || '')

export const CARRIERS = [
  { id: 'UPS', link: (n) => `https://www.ups.com/track?tracknum=${n}` },
  { id: 'FedEx', link: (n) => `https://www.fedex.com/fedextrack/?trknbr=${n}` },
  { id: 'USPS', link: (n) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}` },
  { id: 'DHL', link: (n) => `https://www.dhl.com/us-en/home/tracking.html?tracking-id=${n}` },
  { id: 'Other', link: null },
]

export const STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware',
  DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa',
  KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico',
  NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island',
  SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
  WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
}
