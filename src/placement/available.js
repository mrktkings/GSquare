// Small on purpose: product pages load this to decide whether to show "See it in your room".
import list from '../data/lamp-list.json'

const lamps = new Set(list)

/** Whether there is a lamp to place for this design, in this glass if one is given. */
export const canPlace = (slug, glassId) =>
  glassId ? lamps.has(`${slug}/${glassId}`) : list.some((name) => name.startsWith(`${slug}/`))
