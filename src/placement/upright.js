// Works out which way is up, and which way the walls face, from the straight edges in a room.
//
// Most long edges in a room run straight up, or level along one of two directions. Each edge seen lies
// in a plane through the camera, so the right "up" is the one that explains the most edges that way.
// A phone's motion sensor knows better; this is for cameras that don't have one.
//
// Axes are the camera's: x right, y down, z forward.

const GRID = Math.PI / 72 // 2.5 degrees
const YAWS = 45 // slots of 2 degrees: walls look the same every quarter turn
const LOOSE = 0.045 // how far off an edge may run and still count, in radians
const BESIDE = 25 // pixels: edges side by side, like the folds of a curtain, count as one
const WEIGHT = 13 // how much the edges say against what is likely anyway

/** Straight edges in a small grey picture, longest first: middle, half its length, direction, and how much it counts. */
export function edges({ w, h, d }, noise = 2, most = 90) {
  const n = w * h
  const a = new Float32Array(n), strength = new Float32Array(n), angle = new Float32Array(n)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
      a[i] = (d[i] * 4 + (d[i - 1] + d[i + 1] + d[i - w] + d[i + w]) * 2 + d[i - w - 1] + d[i - w + 1] + d[i + w - 1] + d[i + w + 1]) / 16
    }
  }
  const least = Math.max(1.6, noise * 1.1)
  const order = Array.from({ length: 64 }, () => [])
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2, i = y * w + 2; x < w - 2; x++, i++) {
      const gx = (a[i + 1] - a[i - 1]) * 0.5, gy = (a[i + w] - a[i - w]) * 0.5
      const s = Math.hypot(gx, gy)
      if (s < least) continue
      strength[i] = s
      angle[i] = Math.atan2(gy, gx)
      order[Math.min(63, Math.floor(s * 2))].push(i)
    }
  }
  const used = new Uint8Array(n)
  const near = [-w - 1, -w, -w + 1, -1, 1, w - 1, w, w + 1]
  const out = []
  for (let b = 63; b >= 0; b--) {
    for (const seed of order[b]) {
      if (used[seed]) continue
      // Grow along pixels whose brightness changes in the same direction.
      const part = [seed]
      used[seed] = 1
      let sc = Math.cos(angle[seed]), ss = Math.sin(angle[seed]), mean = angle[seed]
      for (let k = 0; k < part.length; k++) {
        for (const o of near) {
          const j = part[k] + o
          if (used[j] || !strength[j]) continue
          const t = Math.abs(angle[j] - mean)
          if (Math.min(t, 2 * Math.PI - t) > 0.36) continue
          used[j] = 1
          part.push(j)
          sc += Math.cos(angle[j]); ss += Math.sin(angle[j])
          mean = Math.atan2(ss, sc)
        }
      }
      if (part.length < 14) continue
      let s = 0, sx = 0, sy = 0
      for (const i of part) { const k = strength[i]; s += k; sx += k * (i % w); sy += k * Math.floor(i / w) }
      const mx = sx / s, my = sy / s
      let xx = 0, xy = 0, yy = 0
      for (const i of part) { const k = strength[i], x = (i % w) - mx, y = Math.floor(i / w) - my; xx += k * x * x; xy += k * x * y; yy += k * y * y }
      const t = 0.5 * Math.atan2(2 * xy, xx - yy)
      const c = Math.cos(t), e = Math.sin(t)
      const across = Math.sqrt(Math.max(0, xx * e * e - 2 * xy * c * e + yy * c * c) / s)
      let lo = 1e9, hi = -1e9
      for (const i of part) { const q = ((i % w) - mx) * c + (Math.floor(i / w) - my) * e; lo = Math.min(lo, q); hi = Math.max(hi, q) }
      const long = hi - lo
      if (long < 14 || across > 1.5 || across > long * 0.06) continue
      const off = (lo + hi) / 2
      out.push({ x: mx + c * off, y: my + e * off, half: long / 2, c, e })
    }
  }
  const list = out.sort((p, q) => q.half - p.half).slice(0, most)
  for (const p of list) {
    let many = 0
    for (const q of list) {
      const turn = (p.c * q.e - p.e * q.c) / 0.1, gap = Math.hypot(p.x - q.x, p.y - q.y) / BESIDE
      many += Math.exp(-turn * turn - gap * gap) * Math.min(1, q.half / p.half)
    }
    p.share = 1 / many
  }
  return list
}

/** The planes those edges make with the camera, turned into the world: normal, direction of the middle, weight. */
export function planes(list, { focal, cx, cy }, R = [1, 0, 0, 0, 1, 0, 0, 0, 1]) {
  return list.map(({ x, y, half, c, e, share }) => {
    const m = [(x - cx) / focal, (y - cy) / focal, 1]
    const v = [c, e, 0]
    const n = [m[1] * v[2] - m[2] * v[1], m[2] * v[0] - m[0] * v[2], m[0] * v[1] - m[1] * v[0]]
    const l = Math.hypot(...n), k = Math.hypot(...m)
    const back = (p, q) => [0, 1, 2].map((i) => (R[i] * p[0] + R[3 + i] * p[1] + R[6 + i] * p[2]) / q)
    const weight = (Math.min(half, 45) / 45) * share
    return { n: back(n, l), m: back(m, k), weight, loose: LOOSE + 0.5 / half }
  })
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l) }

const votes = new Float32Array(YAWS)

/** How well one "up" explains the edges. Leaves the best direction of the walls in `votes.best`. */
function explain(list, up) {
  const east = unit(Math.abs(up[0]) < 0.9 ? cross(up, [1, 0, 0]) : cross(up, [0, 0, 1]))
  const north = cross(up, east)
  votes.fill(0)
  let upright = 0
  for (const s of list) {
    const { n, m, weight, loose } = s
    // Upright: "up" lies in the plane. The angle is as it looks in the picture.
    const along = dot(up, m)
    const flat = Math.sqrt(Math.max(1 - along * along, 0.01))
    const r = dot(n, up) / flat / loose
    const v = r * r < 1 ? weight * (1 - r * r) : 0
    // Level: the plane meets the level through the camera in one direction, which votes for a wall.
    const h = cross(n, up)
    const l = Math.hypot(...h)
    let slot = -1, sure = 0
    if (l > 0.12) {
      const t = Math.atan2(dot(h, north), dot(h, east)) / (Math.PI / 2)
      slot = (t - Math.floor(t)) * YAWS
      // An edge that points nearly at the camera says little about its direction.
      const side = Math.sqrt(Math.max(1 - (dot(h, m) / l) ** 2, 0))
      sure = weight * Math.min(1, side * 2)
    }
    if (v > 0) { upright += v; s.v = v } else s.v = 0
    if (slot >= 0) {
      const k = Math.floor(slot), f = slot - k
      const w = Math.max(0, sure - v)
      votes[k % YAWS] += w * (1 - f)
      votes[(k + 1) % YAWS] += w * f
    }
  }
  let best = 0, at = 0
  for (let k = 0; k < YAWS; k++) {
    const q = votes[(k + YAWS - 1) % YAWS] * 0.6 + votes[k] + votes[(k + 1) % YAWS] * 0.6
    if (q > best) { best = q; at = k }
  }
  const t = (at / YAWS) * Math.PI / 2
  votes.best = [0, 1, 2].map((i) => Math.cos(t) * east[i] + Math.sin(t) * north[i])
  votes.level = best
  votes.upright = upright
  return upright + best
}

// How high above the camera's level a light's spot usually is, in radians, and how much that varies.
const HEIGHT = { ceiling: [0.9, 0.34], wall: [0.14, 0.22] }
// People hold a camera nearly level, give or take 4 degrees, and rarely more.
const bell = (x, wide) => Math.exp(-0.5 * (x / wide) ** 2) / wide
const level = (tilt) => Math.log(0.98 * bell(tilt, 0.07) + 0.02 * bell(tilt, 0.12))

/** Which way is up, given edges from one or more views and the spot where a light is being put.
 *  @param {{ n: number[], m: number[], weight: number, loose: number }[]} list from planes()
 *  @param {number[]} ray towards the spot, in the same axes @param {'ceiling' | 'wall'} hang
 *  Returns up, the wall's direction towards the room if it can tell, and how sure it is, from 0 to 1. */
export function upright(list, ray, hang) {
  const [high, spread] = HEIGHT[hang]
  const spot = unit(ray)
  // p: how far the camera looks up. r: how far it is tilted sideways.
  const dir = (p, r) => { const c = Math.cos(r); return [Math.sin(r), -Math.cos(p) * c, Math.sin(p) * c] }
  let total = 1
  for (const s of list) total += s.weight
  const score = (p, r) => {
    const up = dir(p, r)
    const e = Math.asin(Math.max(-1, Math.min(1, dot(up, spot))))
    return (WEIGHT * explain(list, up)) / Math.sqrt(total) - 0.5 * ((e - high) / spread) ** 2 + level(r)
  }
  // The camera's own tilt, if the spot is at the usual height.
  const middle = high - Math.atan2(-spot[1], Math.hypot(spot[0], spot[2]))
  const cells = []
  for (let p = middle - 2.4 * spread; p <= middle + 2.4 * spread; p += GRID) for (let r = -0.3; r <= 0.3; r += GRID) if (Math.abs(p) < 1.45) cells.push({ p, r, s: score(p, r) })
  if (!cells.length) return { up: dir(0, 0), wall: null, sure: 0 }
  const top = cells.reduce((a, b) => (b.s > a.s ? b : a))
  let best = top
  for (let step = GRID / 2; step > 0.003; step /= 2) {
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = best.p + i * step, r = best.r + j * step, s = score(p, r)
      if (s > best.s) best = { p, r, s }
    }
  }
  // How much of the chance lies near the best one. When that's little, the average is the safer answer.
  let sum = 0, close = 0
  const mean = [0, 0, 0]
  for (const c of cells) {
    const k = Math.exp(c.s - top.s)
    sum += k
    if (Math.hypot(c.p - top.p, c.r - top.r) < 0.14) close += k
    dir(c.p, c.r).forEach((v, i) => { mean[i] += k * v })
  }
  const sure = close / sum
  const share = Math.min(1, Math.max(0, (sure - 0.6) / 0.15))
  const exact = dir(best.p, best.r)
  const up = unit(unit(mean).map((v, i) => v * (1 - share) + exact[i] * share))
  explain(list, up)
  const { best: along, level: flat } = votes
  return { up, wall: hang === 'wall' && share > 0.5 && flat > 1.2 ? facing(list, up, along, spot) : null, sure }
}

/** The way the wall at a spot faces, for when "up" is already known. Null if it can't tell. */
export function wallAt(list, up, ray) {
  let total = 0
  for (const s of list) total += s.weight
  explain(list, up)
  const { best, level: flat, upright: straight } = votes
  return flat > 1.2 && flat > 0.35 * (total - straight) ? facing(list, up, best, unit(ray)) : null
}

/** Of the four ways a wall can face, the one that fits the spot: towards the camera, and with its own
 *  level edges near the spot. Null if it would be seen too much from the side to be sure. */
function facing(list, up, along, spot) {
  const other = cross(up, along)
  let best = null
  for (const [n, a] of [[along, other], [other, along]]) {
    const towards = -dot(n, spot)
    let near = 0
    for (const s of list) {
      const h = cross(s.n, up), l = Math.hypot(...h)
      if (l < 0.12 || Math.abs(dot(h, a)) / l < 0.99) continue
      const gap = 1 - dot(s.m, spot)
      near += s.weight * Math.exp(-gap / 0.03)
    }
    const score = Math.abs(towards) * (0.6 + Math.min(near, 1.5))
    if (Math.abs(towards) > 0.6 && score > (best?.score ?? 0)) best = { score, n: towards > 0 ? n : n.map((x) => -x) }
  }
  return best?.n ?? null
}

/** How a light stands: its own axes (right, up, out of the wall) as the columns of a rotation, row by row.
 *  Without a wall to go by, it faces the camera. */
export function stand(up, wall, ray) {
  let out = wall ?? unit([-ray[0], -ray[1], -ray[2]])
  let k = dot(out, up)
  out = out.map((x, i) => x - k * up[i])
  if (Math.hypot(...out) < 0.05) { k = up[1]; out = [0, 1, 0].map((x, i) => x - k * up[i]) } // right underneath
  out = unit(out)
  const right = cross(up, out)
  return [right[0], up[0], out[0], right[1], up[1], out[1], right[2], up[2], out[2]]
}
