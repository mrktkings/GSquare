import lamps from '../data/lamps.json'

const title = (slug) => slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')

/** Everything the scene needs to know about one light. Lengths are in metres, measured from the middle
 *  of its wall plate, or from the ceiling for a chandelier: x to the right, y up, z out into the room. */
const spec = (key) => {
  const [design, glass] = key.split('/')
  const folder = `/media/lights/${key}`
  const ceiling = design.endsWith('chandelier')
  return {
    key, design, glass,
    designName: title(design), glassName: title(glass),
    thumb: `${folder}/thumb.webp`, model: `${folder}/model.glb`,
    ...lamps[key], // low and high corners, bulbs, shade (radius and height), light (colour through the glass)
    open: !['opal-cone', 'rose-lantern'].includes(glass), // light also goes straight up out of the top
    hang: ceiling ? 'ceiling' : 'wall',
    start: ceiling ? 0.7 : 1, // size when placed: ceilings are further away than walls
  }
}

export const SPECS = Object.fromEntries(Object.keys(lamps).map((key) => [key, spec(key)]))
export const ALL = Object.values(SPECS)
export const DESIGNS = [...new Set(ALL.map((s) => s.design))]
export const glassesOf = (design) => ALL.filter((s) => s.design === design)

/** The light for a product page's choice, or the nearest thing to it. */
export const specFor = (slug, glassId) =>
  SPECS[`${slug}/${glassId}`] ?? glassesOf(slug)[0] ?? SPECS['jali-sconce/flower-mosaic']

// Angles to see a light from, in degrees. Yaw turns it right; pitch tips its top towards you.
export const ANGLES = {
  wall: [
    { name: 'Straight', yaw: 0, pitch: 0 },
    { name: 'Angled left', yaw: -38, pitch: 0 },
    { name: 'Angled right', yaw: 38, pitch: 0 },
    { name: 'Left side', yaw: -78, pitch: 0 },
    { name: 'Right side', yaw: 78, pitch: 0 },
    { name: 'From below', yaw: 0, pitch: -28 },
    { name: 'From above', yaw: 0, pitch: 28 },
  ],
  ceiling: [
    { name: 'Straight', yaw: 0, pitch: 0 },
    { name: 'Turned', yaw: 36, pitch: 0 },
    { name: 'From below', yaw: 0, pitch: -28 },
    { name: 'From above', yaw: 0, pitch: 28 },
  ],
}

// Rooms to try without a camera. "turn" is the angle of the wall in the picture.
export const ROOMS = [
  { id: 'bedroom', name: 'Bedroom', turn: 0, for: 'wall' },
  { id: 'sitting-room', name: 'Sitting room', turn: 0, for: 'wall' },
  { id: 'hallway', name: 'Hallway', turn: 22, for: 'wall' },
  { id: 'dining-room', name: 'Dining room', turn: 0, for: 'ceiling' },
]
