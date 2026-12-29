// Works out how the camera moves from its own picture, so a light can stay on its spot in the room.
//
// It picks small details in the room (corners, edges), follows them from frame to frame, and solves for
// the camera's place and direction that explains where they all went. Every so often it keeps a view.
// Kept views tell how far away each detail is, and let it find its place again after looking elsewhere.
//
// Axes here are the camera's own: x right, y down, z forward. The first view is the start of the world.
// Pictures are small and grey; "level" n is the picture halved n times. Nothing here touches the page.

const LEVELS = 4
const N = 8 // a detail is an N by N patch
const NN = N * N
const NEAR = 1 / 2.4 // details are first taken to be this far away (1 / metres)
const MOST = 280 // details followed at once
const CELL = 14 // one new detail at most in each square of this size
const VIEWS = 48 // views kept
const WINDOW = 9 // views worked on together
const STEP = 6 // milliseconds of learning at a time
const UNSURE = 0.4 // how wrong a first guess of distance can be, as a share of it
const FIRM = 0.02 // (share)² below which a distance counts as known

// ---- small matrices, row by row ----

const mul = (a, b) => {
  const o = new Float64Array(9)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]
  return o
}
const flip = (a) => Float64Array.of(a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8])
const same = () => Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1)

/** The rotation that turns by |v| radians around v. */
export function turning(x, y, z) {
  const t = Math.hypot(x, y, z)
  const a = t < 1e-8 ? 1 : Math.sin(t) / t
  const b = t < 1e-8 ? 0.5 : (1 - Math.cos(t)) / (t * t)
  return Float64Array.of(
    1 - b * (y * y + z * z), b * x * y - a * z, b * x * z + a * y,
    b * x * y + a * z, 1 - b * (x * x + z * z), b * y * z - a * x,
    b * x * z - a * y, b * y * z + a * x, 1 - b * (x * x + y * y))
}

/** The other way round: which way and how far a rotation turns. */
export function turned(R) {
  const c = Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2))
  const t = Math.acos(c)
  const k = t < 1e-6 ? 0.5 : t / (2 * Math.sin(t) || 1e-9)
  return [(R[7] - R[5]) * k, (R[2] - R[6]) * k, (R[3] - R[1]) * k]
}

/** The angle between two rotations. */
const apart = (A, B) => Math.hypot(...turned(mul(A, flip(B))))

/** Takes out the rounding errors that build up. */
function square(R) {
  let l = Math.hypot(R[0], R[1], R[2])
  for (let i = 0; i < 3; i++) R[i] /= l
  const d = R[0] * R[3] + R[1] * R[4] + R[2] * R[5]
  for (let i = 0; i < 3; i++) R[3 + i] -= d * R[i]
  l = Math.hypot(R[3], R[4], R[5])
  for (let i = 0; i < 3; i++) R[3 + i] /= l
  R[6] = R[1] * R[5] - R[2] * R[4]
  R[7] = R[2] * R[3] - R[0] * R[5]
  R[8] = R[0] * R[4] - R[1] * R[3]
  return R
}

/** The rotation that takes directions a, b to c, d. Null if they can't be the same pair. */
function twist(a, b, c, d) {
  const ab = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cd = c[0] * d[0] + c[1] * d[1] + c[2] * d[2]
  if (Math.abs(Math.acos(Math.min(1, ab)) - Math.acos(Math.min(1, cd))) > 0.05 || ab > 0.998) return null
  const axes = (p, q) => {
    const m = [p[0] + q[0], p[1] + q[1], p[2] + q[2]], n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
    const l = Math.hypot(...m), k = Math.hypot(...n)
    for (let i = 0; i < 3; i++) { m[i] /= l; n[i] /= k }
    return Float64Array.of(...m, ...n, m[1] * n[2] - m[2] * n[1], m[2] * n[0] - m[0] * n[2], m[0] * n[1] - m[1] * n[0])
  }
  return mul(flip(axes(c, d)), axes(a, b))
}

/** Solves A x = b for a symmetric A, leaving x in b. False if there isn't one answer. */
function solve(A, b, n) {
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = A[i * n + j]
      for (let k = 0; k < j; k++) s -= A[i * n + k] * A[j * n + k]
      if (i === j) { if (s <= 1e-12) return false; A[i * n + i] = Math.sqrt(s) } else A[i * n + j] = s / A[j * n + j]
    }
  }
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= A[i * n + k] * b[k]; b[i] = s / A[i * n + i] }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= A[k * n + i] * b[k]; b[i] = s / A[i * n + i] }
  return true
}

// ---- pictures ----

/** The picture, and the picture halved again and again. */
function pyramid(grey, w, h) {
  const out = [{ w, h, d: Float32Array.from(grey) }]
  for (let l = 1; l < LEVELS; l++) {
    const a = out[l - 1]
    const W = a.w >> 1
    const H = a.h >> 1
    const d = new Float32Array(W * H)
    for (let y = 0; y < H; y++) {
      let i = y * 2 * a.w
      for (let x = 0; x < W; x++, i += 2) d[y * W + x] = (a.d[i] + a.d[i + 1] + a.d[i + a.w] + a.d[i + a.w + 1]) * 0.25
    }
    out.push({ w: W, h: H, d })
  }
  return out
}

/** How grainy a picture is: the typical size of what is left after smoothing. */
function grain({ w, h, d }) {
  const count = new Uint32Array(256)
  let n = 0
  for (let y = 2; y < h - 2; y += 3) {
    for (let x = 2; x < w - 2; x += 3) {
      const i = y * w + x
      const v = Math.abs(d[i - w - 1] + d[i - w + 1] + d[i + w - 1] + d[i + w + 1] - 2 * (d[i - 1] + d[i + 1] + d[i - w] + d[i + w]) + 4 * d[i])
      count[Math.min(255, Math.floor(v * 4))]++
      n++
    }
  }
  let k = 0
  for (let s = 0; k < 256; k++) { s += count[k]; if (s > n * 0.4) break }
  return Math.max(0.6, (k + 0.5) / 4 / (0.524 * 6)) // 40% of a normal spread lies within 0.524 of it
}

// Reused by every search, to keep the garbage collector quiet.
const big = new Float32Array((N + 2) * (N + 2))
const ata = new Float64Array(25)
const atb = new Float64Array(5)
const found = { u: 0, v: 0, like: 0, a: 0, b: 0, c: 0 }

/** How far picture B is turned from picture A, starting from a guess. Good for big, quick moves.
 *  Returns how alike the parts that agree then are, from 0 to 1, and what is left over in the rest. */
function spin(A, B, focal, R, noise = 2, levels = [3, 2]) {
  let like = 0
  let rest = 1e9
  for (const l of levels) {
    const { w, h, d } = A[l]
    const b = B[l].d
    const f = focal / (1 << l)
    const cx = (w - 1) / 2
    const cy = (h - 1) / 2
    let gain = 1
    let lift = 0
    let scale = 12
    for (let it = 0; it < (l === 3 ? 12 : 6); it++) {
      ata.fill(0)
      atb.fill(0)
      let off = 0, n = 0, sw = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, left = 0
      for (let y = 1; y < h - 1; y++) {
        const Y = (y - cy) / f
        for (let x = 1; x < w - 1; x++) {
          const X = (x - cx) / f
          const pz = R[6] * X + R[7] * Y + R[8]
          if (pz < 0.2) continue
          const u = f * (R[0] * X + R[1] * Y + R[2]) / pz + cx
          const v = f * (R[3] * X + R[4] * Y + R[5]) / pz + cy
          if (!(u >= 0 && v >= 0 && u < w - 1 && v < h - 1)) continue
          const ui = u | 0, vi = v | 0, fu = u - ui, fv = v - vi, k = vi * w + ui
          const seen = (b[k] * (1 - fu) + b[k + 1] * fu) * (1 - fv) + (b[k + w] * (1 - fu) + b[k + w + 1] * fu) * fv
          const i = y * w + x
          const a = d[i]
          const gx = (d[i + 1] - d[i - 1]) * 0.5 * f
          const gy = (d[i + w] - d[i - w]) * 0.5 * f
          const r = seen - gain * a - lift
          const e = r / scale
          const k2 = 1 / (1 + e * e)
          off += Math.abs(r)
          left += Math.min(Math.abs(r), 12)
          n++
          sw += k2
          sa += k2 * a; sb += k2 * seen; saa += k2 * a * a; sbb += k2 * seen * seen; sab += k2 * a * seen
          const j0 = -gx * X * Y - gy * (1 + Y * Y)
          const j1 = gx * (1 + X * X) + gy * X * Y
          const j2 = gy * X - gx * Y
          const w0 = k2 * j0, w1 = k2 * j1, w2 = k2 * j2, w3 = k2 * a
          ata[0] += w0 * j0; ata[5] += w1 * j0; ata[6] += w1 * j1
          ata[10] += w2 * j0; ata[11] += w2 * j1; ata[12] += w2 * j2
          ata[15] += w3 * j0; ata[16] += w3 * j1; ata[17] += w3 * j2; ata[18] += w3 * a
          ata[20] += w0; ata[21] += w1; ata[22] += w2; ata[23] += w3; ata[24] += k2
          atb[0] += w0 * r; atb[1] += w1 * r; atb[2] += w2 * r; atb[3] += w3 * r; atb[4] += k2 * r
        }
      }
      if (n < w * h * 0.2) return { like: 0, rest: 1e9 }
      const va = saa - sa * sa / sw
      const vb = sbb - sb * sb / sw
      like = (sab - sa * sb / sw) / Math.sqrt(Math.max(va * vb, 1e-6))
      rest = left / n
      scale = Math.max(3 * noise / (1 << l), 0.8, 1.2 * off / n)
      for (let i = 0; i < 3; i++) ata[i * 6] += 4 // stay put where there is nothing to see
      ata[18] += 1
      ata[24] += 1e-3
      if (!solve(ata, atb, 5)) return { like, rest }
      const m = turning(-atb[0] / gain, -atb[1] / gain, -atb[2] / gain)
      R.set(mul(R, m))
      gain = Math.min(2.5, Math.max(0.4, gain + atb[3]))
      lift += atb[4]
      if (Math.hypot(atb[0], atb[1], atb[2]) * f < 0.02) break
    }
  }
  return { like, rest }
}

// ---- details ----

/** Cuts a detail out of the view it was first seen in, as it should look from here.
 *  The four numbers say how a step in this picture maps to one in that view. */
function cut(t, view, u0, v0, l, a, b, c, d) {
  const s = Math.sqrt(Math.abs(a * d - b * c)) * (1 << l)
  const hl = Math.max(0, Math.min(LEVELS - 1, Math.round(Math.log2(Math.max(s, 1e-3)))))
  const { w, h, d: p } = view.pictures[hl]
  const k = 1 / (1 << hl)
  const q = (1 << l) * k
  const cu = (u0 + 0.5) * k - 0.5
  const cv = (v0 + 0.5) * k - 0.5
  const M = N + 2
  const half = (M - 1) / 2
  const reach = half * q
  if (cu - reach * (Math.abs(a) + Math.abs(b)) < 0 || cv - reach * (Math.abs(c) + Math.abs(d)) < 0
    || cu + reach * (Math.abs(a) + Math.abs(b)) >= w - 1 || cv + reach * (Math.abs(c) + Math.abs(d)) >= h - 1) return false
  for (let y = 0, o = 0; y < M; y++) {
    const oy = (y - half) * q
    for (let x = 0; x < M; x++, o++) {
      const ox = (x - half) * q
      const u = cu + a * ox + b * oy
      const v = cv + c * ox + d * oy
      const ui = u | 0, vi = v | 0, fu = u - ui, fv = v - vi, i = vi * w + ui
      big[o] = (p[i] * (1 - fu) + p[i + 1] * fu) * (1 - fv) + (p[i + w] * (1 - fu) + p[i + w + 1] * fu) * fv
    }
  }
  let mean = 0, mx = 0, my = 0
  for (let y = 0, o = 0; y < N; y++) {
    for (let x = 0; x < N; x++, o++) {
      const i = (y + 1) * M + x + 1
      t.p[o] = big[i]
      t.x[o] = (big[i + 1] - big[i - 1]) * 0.5
      t.y[o] = (big[i + M] - big[i - M]) * 0.5
      mean += t.p[o]; mx += t.x[o]; my += t.y[o]
    }
  }
  mean /= NN; mx /= NN; my /= NN
  let xx = 0, xy = 0, yy = 0, pp = 0
  for (let o = 0; o < NN; o++) {
    t.p[o] -= mean; t.x[o] -= mx; t.y[o] -= my
    xx += t.x[o] * t.x[o]; xy += t.x[o] * t.y[o]; yy += t.y[o] * t.y[o]; pp += t.p[o] * t.p[o]
  }
  t.xx = xx; t.xy = xy; t.yy = yy; t.pp = pp
  t.a = a; t.b = b; t.c = c; t.d = d
  return pp > 1e-3
}

/** Slides a detail over the picture until it fits. "hold" keeps it near the guess in directions where
 *  the detail says nothing, such as along an edge. */
function slide(t, { w, h, d }, u0, v0, hold, noise) {
  let u = u0, v = v0, like = 0, left = 0, gain = 1
  for (let it = 0; it < 10; it++) {
    const x0 = u - (N - 1) / 2
    const y0 = v - (N - 1) / 2
    if (!(x0 >= 0 && y0 >= 0 && x0 < w - N && y0 < h - N)) return false
    const ui = x0 | 0, vi = y0 | 0, fu = x0 - ui, fv = y0 - vi
    const k00 = (1 - fu) * (1 - fv), k01 = fu * (1 - fv), k10 = (1 - fu) * fv, k11 = fu * fv
    let s = 0, ss = 0, sp = 0, sx = 0, sy = 0
    for (let y = 0, o = 0; y < N; y++) {
      let i = (vi + y) * w + ui
      for (let x = 0; x < N; x++, o++, i++) {
        const q = d[i] * k00 + d[i + 1] * k01 + d[i + w] * k10 + d[i + w + 1] * k11
        s += q; ss += q * q; sp += q * t.p[o]; sx += q * t.x[o]; sy += q * t.y[o]
      }
    }
    // The patch's own values add up to zero, so evenly brighter or darker pictures make no difference.
    const vv = Math.max(ss - s * s / NN, 1e-3)
    like = sp / Math.sqrt(vv * t.pp)
    gain = Math.min(3, Math.max(0.33, sp / t.pp))
    left = vv - 2 * gain * sp + gain * gain * t.pp
    let bx = gain * (sx - gain * t.px), by = gain * (sy - gain * t.py)
    const g2 = gain * gain
    bx += hold * (u - u0)
    by += hold * (v - v0)
    const xx = g2 * t.xx + hold, yy = g2 * t.yy + hold, xy = g2 * t.xy
    const det = xx * yy - xy * xy
    if (det < 1e-9) return false
    let dx = (yy * bx - xy * by) / det
    let dy = (xx * by - xy * bx) / det
    const far = Math.hypot(dx, dy)
    if (far > 2) { dx *= 2 / far; dy *= 2 / far }
    u -= dx
    v -= dy
    if (far < 0.015) break
  }
  const spread = Math.max(left / (NN - 4), noise * noise)
  const k = gain * gain / spread
  found.u = u; found.v = v; found.like = like
  found.a = t.xx * k; found.b = t.xy * k; found.c = t.yy * k
  return true
}

/** What the surroundings of a place in a picture look like, as 128 answers to "brighter than average?" */
function looks(pictures, u, v, l, out, at) {
  for (let part = 0; part < 2; part++) {
    const level = Math.min(l + 1 + part, LEVELS - 1)
    const gap = l + 1 + part > level ? 2 : 1
    const { w, h, d } = pictures[level]
    const k = 1 / (1 << level)
    const x0 = (u + 0.5) * k - 0.5 - 3.5 * gap, y0 = (v + 0.5) * k - 0.5 - 3.5 * gap
    let mean = 0
    for (let y = 0, o = 0; y < 8; y++) {
      const Y = Math.min(h - 1, Math.max(0, Math.round(y0 + y * gap)))
      for (let x = 0; x < 8; x++, o++) { big[o] = d[Y * w + Math.min(w - 1, Math.max(0, Math.round(x0 + x * gap)))]; mean += big[o] }
    }
    mean /= 64
    let a = 0, b = 0
    for (let o = 0; o < 32; o++) { if (big[o] > mean) a |= 1 << o; if (big[32 + o] > mean) b |= 1 << o }
    out[at + part * 2] = a
    out[at + part * 2 + 1] = b
  }
}
const ones = (x) => { x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24 }

/** How much a detail this far from a light, in pixels, says about its spot. */
const beside = (x, y) => Math.exp(-(x * x + y * y) / 8100)

const trust = (p) => (p.hits + 1) / (p.hits + p.misses + 2)
const patch = () => ({ p: new Float32Array(NN), x: new Float32Array(NN), y: new Float32Array(NN), a: NaN })

// ---- a phone's motion sensor ----

/** Remembers which way the phone faced lately, and learns how far the camera's pictures lag behind. */
export class Compass {
  constructor() {
    this.log = []
    this.lag = 40 // milliseconds
    this.miss = new Float64Array(17) // how badly each lag fits, in steps of 10 ms
    this.seen = []
    this.went = 0
    this.off = 0
    this.trusted = true // until what it says and what the camera sees are two different things
  }

  /** @param {number} time in milliseconds @param {Float64Array} R turns the sensor's world into the camera's axes */
  add(time, R) {
    this.log.push({ time, R })
    if (this.log.length > 90) this.log.shift()
  }

  at(time) {
    const { log } = this
    if (!log.length) return null
    let i = log.length - 1
    while (i > 0 && log[i - 1].time > time) i--
    const b = log[i], a = log[i - 1]
    if (!a || time >= b.time) return b.R
    const t = turned(mul(b.R, flip(a.R)))
    const k = Math.max(0, (time - a.time) / (b.time - a.time))
    return mul(turning(t[0] * k, t[1] * k, t[2] * k), a.R)
  }

  /** Which way the phone faced when a picture was taken. */
  when(time) { return this.at(time - this.lag) }

  /** Compares how far the picture turned lately with how far the sensor says it did. */
  learn(time, R) {
    const { seen, miss } = this
    seen.push({ time, R })
    if (seen.length < 5) return
    const old = seen.shift()
    const pic = mul(R, flip(old.R))
    if (Math.hypot(...turned(pic)) < 0.02) return
    for (let i = 0; i < miss.length; i++) {
      const a = this.at(time - i * 10), b = this.at(old.time - i * 10)
      miss[i] = miss[i] * 0.97 + Math.min(0.01, turned(mul(pic, flip(mul(a, flip(b))))).reduce((s, x) => s + x * x, 0))
    }
    const best = miss.indexOf(Math.min(...miss)) * 10
    const a = this.at(time - best), b = this.at(old.time - best)
    this.went = this.went * 0.99 + Math.hypot(...turned(pic))
    this.off = this.off * 0.99 + Math.hypot(...turned(mul(pic, flip(mul(a, flip(b))))))
    if (this.went > 1 && this.off > 0.5 * this.went) this.trusted = false
    this.lag += (best - this.lag) * 0.2
  }
}

// ---- the tracker ----

export class Tracker {
  /** @param {number} width @param {number} height of the grey pictures @param {number} focal the camera's focal length in those pixels, if only roughly */
  constructor(width, height, focal) {
    this.w = width
    this.h = height
    this.cx = (width - 1) / 2
    this.cy = (height - 1) / 2
    this.focal = this.focal0 = focal
    this.short = focal * 0.7 // no phone or laptop camera sees much wider or narrower than that
    this.long = focal * 1.28
    this.views = []
    this.points = []
    this.spots = new Map()
    this.R = same() // turns the world into the camera's axes
    this.C = new Float64Array(3) // where the camera is
    this.step = same() // its last turn
    this.speed = [0, 0, 0] // how far it moves from one picture to the next
    this.state = 'new'
    this.weak = 0
    this.time = 0
    this.nextView = 1
    this.job = null // learning under way
    this.keen = 1 / 0.12 ** 2 // how sure it is of the focal length: within 12% at first
    this.room(MOST * 2)
  }

  room(n) {
    this.o = {
      n: 0, point: new Array(n), d: new Float64Array(n * 3), q: new Float64Array(n * 3), far: new Float64Array(n), spread: new Float64Array(n),
      z: new Float64Array(n * 2), s: new Float64Array(n * 3), w: new Float64Array(n), chi: new Float64Array(n), like: new Float64Array(n),
    }
  }

  /** Where a detail should be in a picture taken from R, C. Fills `at` with place, warp and how squarely it's seen. */
  aim(p, R, C, at) {
    const { focal: f, cx, cy } = this
    const { view, far } = p
    const [dx, dy, dz] = p.d
    const x = dx + far * (view.C[0] - C[0]), y = dy + far * (view.C[1] - C[1]), z = dz + far * (view.C[2] - C[2])
    const px = R[0] * x + R[1] * y + R[2] * z, py = R[3] * x + R[4] * y + R[5] * z, pz = R[6] * x + R[7] * y + R[8] * z
    if (pz < 0.15) return false
    const X = px / pz, Y = py / pz
    at.u = f * X + cx
    at.v = f * Y + cy
    if (!(at.u > 3 && at.v > 3 && at.u < this.w - 4 && at.v < this.h - 4)) return false
    // How much it is seen from the side compared with when it was first seen.
    const cos = (x * dx + y * dy + z * dz) / Math.sqrt((x * x + y * y + z * z) * (dx * dx + dy * dy + dz * dz))
    if (cos < 0.8) return false
    // One step across or down in the first view, seen from here (over f, which cancels out).
    const H = view.R
    const ax = R[0] * H[0] + R[1] * H[1] + R[2] * H[2], ay = R[3] * H[0] + R[4] * H[1] + R[5] * H[2], az = R[6] * H[0] + R[7] * H[1] + R[8] * H[2]
    const bx = R[0] * H[3] + R[1] * H[4] + R[2] * H[5], by = R[3] * H[3] + R[4] * H[4] + R[5] * H[5], bz = R[6] * H[3] + R[7] * H[4] + R[8] * H[5]
    const a = (ax - X * az) / pz, b = (bx - X * bz) / pz, c = (ay - Y * az) / pz, d = (by - Y * bz) / pz
    const det = a * d - b * c
    if (det < 0.16 || det > 6) return false
    at.a = d / det; at.b = -b / det; at.c = -c / det; at.d = a / det
    return true
  }

  /** Looks for details in the picture near where they should be. Fills this.o with what it finds. */
  search(points, pictures, R, C, from, down, near, least) {
    const { o } = this
    const at = this.at ??= {}
    const noise = this.noise ?? 2
    o.n = 0
    for (const p of points) {
      p.tried = this.time
      p.fits = false
      if (!this.aim(p, R, C, at)) { p.tried = -1; continue }
      let { u, v } = at
      let l = Math.max(from, p.level)
      const last = Math.max(down, p.level)
      let ok = false
      for (; l >= last; l--) {
        const t = p.patches[l] ??= patch()
        if (!(Math.abs(t.a - at.a) < 0.04 && Math.abs(t.b - at.b) < 0.04 && Math.abs(t.c - at.c) < 0.04 && Math.abs(t.d - at.d) < 0.04)) {
          if (!cut(t, p.view, p.u, p.v, l, at.a, at.b, at.c, at.d)) { t.a = NaN; continue }
          let px = 0, py = 0
          for (let i = 0; i < NN; i++) { px += t.p[i] * t.x[i]; py += t.p[i] * t.y[i] }
          t.px = px; t.py = py
        }
        const k = 1 << l
        const n = Math.max(noise / k, 0.5)
        const reach = near / k
        if (!slide(t, pictures[l], (u + 0.5) / k - 0.5, (v + 0.5) / k - 0.5, (n * n) / (reach * reach), n)) { ok = false; continue }
        ok = found.like > least
        if (!ok) break
        u = (found.u + 0.5) * k - 0.5
        v = (found.v + 0.5) * k - 0.5
        this.scale = k
      }
      if (!ok || Math.hypot(u - at.u, v - at.v) > near * 3) continue
      const i = o.n++
      o.point[i] = p
      o.like[i] = found.like
      const { view, far, d } = p
      o.d[i * 3] = d[0]; o.d[i * 3 + 1] = d[1]; o.d[i * 3 + 2] = d[2]
      for (let j = 0; j < 3; j++) o.q[i * 3 + j] = view.C[j]
      o.far[i] = far
      o.spread[i] = p.spread
      o.z[i * 2] = u; o.z[i * 2 + 1] = v
      // How sure we are of the place found, across and along: from the patch, and never perfect.
      const k = 1 / (this.scale * this.scale)
      const a = found.a * k + 1e-4, b = found.b * k, c = found.c * k + 1e-4
      const det = a * c - b * b
      const floor = 0.006 * (1 + this.scale * this.scale)
      o.s[i * 3] = c / det + floor; o.s[i * 3 + 1] = -b / det; o.s[i * 3 + 2] = a / det + floor
      if (o.n >= o.point.length) break
    }
    return o.n
  }

  /** Moves R and C to where they best explain the details found. Odd ones out are left behind. */
  fit(R, C, guess, stiff, loose) {
    const { o, focal: f, cx, cy } = this
    const H = this.H6 ??= new Float64Array(36)
    const g = this.g6 ??= new Float64Array(6)
    let inside = 0
    const rounds = loose.length
    // Details whose distance is still a guess don't count while there are enough others: they are
    // mostly wrong together, and would pull the camera along.
    let firm = 0
    for (let i = 0; i < o.n; i++) if (o.spread[i] < FIRM * o.far[i] ** 2) firm++
    const only = firm >= 20
    for (let it = 0; it <= rounds; it++) {
      const c2 = loose[Math.min(it, rounds - 1)]
      const sharp = it >= rounds - 2
      H.fill(0)
      g.fill(0)
      inside = 0
      for (let i = 0; i < o.n; i++) {
        const far = o.far[i]
        const mx = o.q[i * 3] - C[0], my = o.q[i * 3 + 1] - C[1], mz = o.q[i * 3 + 2] - C[2]
        const x = o.d[i * 3] + far * mx, y = o.d[i * 3 + 1] + far * my, z = o.d[i * 3 + 2] + far * mz
        const pz = R[6] * x + R[7] * y + R[8] * z
        if (pz < 0.1) { o.w[i] = 0; o.chi[i] = 1e9; continue }
        const iz = 1 / pz
        const X = (R[0] * x + R[1] * y + R[2] * z) * iz, Y = (R[3] * x + R[4] * y + R[5] * z) * iz
        const eu = o.z[i * 2] - f * X - cx, ev = o.z[i * 2 + 1] - f * Y - cy
        // Not knowing how far away it is means not knowing where along one line it should be.
        const nx = R[0] * mx + R[1] * my + R[2] * mz, ny = R[3] * mx + R[4] * my + R[5] * mz, nz = R[6] * mx + R[7] * my + R[8] * mz
        const ju = f * iz * (nx - X * nz), jv = f * iz * (ny - Y * nz)
        const v = o.spread[i]
        const s0 = o.s[i * 3] + v * ju * ju, s1 = o.s[i * 3 + 1] + v * ju * jv, s2 = o.s[i * 3 + 2] + v * jv * jv
        const det = 1 / (s0 * s2 - s1 * s1)
        const a = s2 * det, b = -s1 * det, c = s0 * det
        const chi = eu * (a * eu + b * ev) + ev * (b * eu + c * ev)
        o.chi[i] = chi
        const e = chi / c2
        const w = only && o.spread[i] >= FIRM * far * far ? 0 : sharp ? (e < 4 ? (1 - e / 4) ** 2 : 0) : 1 / (1 + e)
        o.w[i] = w
        if (chi < 9) inside++
        if (it === rounds || !w) continue
        const k = -far * f * iz
        const J = [
          -f * X * Y, f * (1 + X * X), -f * Y, k * (R[0] - X * R[6]), k * (R[1] - X * R[7]), k * (R[2] - X * R[8]),
          -f * (1 + Y * Y), f * X * Y, f * X, k * (R[3] - Y * R[6]), k * (R[4] - Y * R[7]), k * (R[5] - Y * R[8]),
        ]
        for (let p = 0; p < 6; p++) {
          const A = w * (a * J[p] + b * J[6 + p]), B = w * (b * J[p] + c * J[6 + p])
          g[p] += A * eu + B * ev
          for (let q = 0; q <= p; q++) H[p * 6 + q] += A * J[q] + B * J[6 + q]
        }
      }
      if (it === rounds) break
      const [kr, kt] = stiff
      const back = turned(mul(R, flip(guess.R)))
      for (let j = 0; j < 3; j++) {
        H[j * 7] += kr; g[j] -= kr * back[j]
        H[21 + j * 7] += kt; g[3 + j] += kt * (guess.C[j] - C[j])
      }
      this.sure = [H[0], H[7], H[14]]
      if (!solve(H, g, 6)) break
      R.set(mul(turning(g[0], g[1], g[2]), R))
      for (let j = 0; j < 3; j++) C[j] += g[3 + j]
    }
    square(R)
    return inside
  }

  /** Follows one more picture. `facing` is which way a phone's own sensor says it faces, if it has one.
   *  Call think() afterwards, once the answer has been used. */
  follow(grey, facing = null) {
    const pictures = pyramid(grey, this.w, this.h)
    this.time++
    const turn = facing && this.facing ? mul(facing, flip(this.facing)) : null
    this.facing = facing
    // The sensor's own idea of north, against ours.
    if (facing && !this.north) this.north = mul(flip(facing), this.R)
    const sensed = this.sensed = facing && square(mul(facing, this.north))
    if (this.state === 'new') {
      this.pictures = pictures
      this.base = { pictures, R: this.R.slice() }
      this.keep = true
      this.o.n = 0
      this.state = 'ok'
      return this.answer()
    }
    // First, how far the whole picture turned since the last one that made sense.
    const { base } = this
    const guesses = []
    const start = turn ? [turn, same()] : [this.step, same()]
    for (const g of start) {
      const R = this.weak ? mul(g, mul(this.R, flip(base.R))) : g.slice()
      guesses.push({ R, ...spin(base.pictures, pictures, this.focal, R, this.noise) })
    }
    guesses.sort((x, y) => x.rest - y.rest)
    this.pictures = pictures
    this.keep = false
    const stiff = turn ? [4e3, 600] : [400, 600]
    const guess = { R: square(mul(guesses[0].R, base.R)), C: this.C.map((c, i) => c + this.speed[i]) }
    let done = this.state === 'lost' ? null : this.settle(guess, stiff)
    // Something big moving about, like a fan, can fool that. Then the camera more likely held still.
    if (this.state !== 'lost' && !(done?.share > 0.5)) {
      const still = this.settle({ R: turn ? mul(turn, this.R) : this.R.slice(), C: this.C.slice() }, stiff)
      if (still && still.inside > (done?.inside ?? 0)) done = still
    }
    if (!done) {
      this.weak++
      if (this.weak > 4) {
        this.state = 'lost'
        if (!this.job && this.views.length) this.job = this.recover()
      }
      // Keep turning with the picture for now.
      if (turn) this.R = square(mul(turn, this.R))
      else if (guesses[0].like > 0.85) this.R = guess.R
      this.step = same()
      this.speed.fill(0)
      return this.answer()
    }
    const R0 = this.R
    this.weak = 0
    this.step = mul(done.R, flip(R0))
    const t = turned(this.step)
    if (Math.hypot(...t) > 0.35) this.step = same()
    this.speed = this.speed.map((v, i) => v + (done.C[i] - this.C[i] - v) * 0.3)
    this.R = done.R
    this.C = done.C
    this.inside = done.inside
    this.reckon()
    this.keep = true
    this.base = { pictures, R: this.R.slice() }
    for (const spot of this.spots.values()) {
      this.confirm(spot)
      this.measure(spot)
      spot.near += (spot.far - spot.near) * 0.12
      for (let i = 0; i < 3; i++) spot.ease[i] *= 0.85
    }
    if (sensed && (!this.spots.size || [...this.spots.values()].some((s) => s.sure && s.inView))) {
      const t = turned(mul(flip(sensed), this.R))
      this.north = square(mul(this.north, turning(t[0] * 0.05, t[1] * 0.05, t[2] * 0.05)))
    }
    return this.answer()
  }

  /** With the camera's place known, every picture says a little more about how far away new details are. */
  reckon() {
    const { o, R, C, focal: f, cx, cy } = this
    for (let i = 0; i < o.n; i++) {
      const p = o.point[i]
      if (o.chi[i] > 9 || p.spread < 0.0025 * p.far * p.far) continue
      const { far } = p, m = p.view.C
      const mx = m[0] - C[0], my = m[1] - C[1], mz = m[2] - C[2]
      const x = p.d[0] + far * mx, y = p.d[1] + far * my, z = p.d[2] + far * mz
      const iz = 1 / (R[6] * x + R[7] * y + R[8] * z)
      const X = (R[0] * x + R[1] * y + R[2] * z) * iz, Y = (R[3] * x + R[4] * y + R[5] * z) * iz
      const nz = R[6] * mx + R[7] * my + R[8] * mz
      const ju = f * iz * (R[0] * mx + R[1] * my + R[2] * mz - X * nz), jv = f * iz * (R[3] * mx + R[4] * my + R[5] * mz - Y * nz)
      const eu = o.z[i * 2] - f * X - cx, ev = o.z[i * 2 + 1] - f * Y - cy
      const s = 4 * (Math.max(o.s[i * 3], o.s[i * 3 + 2]) + 0.05) // pictures in a row are wrong in much the same way
      const a = (ju * ju + jv * jv) / s, b = (ju * eu + jv * ev) / s
      p.far = Math.min(6, Math.max(0.02, far + Math.max(-0.3 * far, Math.min(0.5 * far, p.spread * b / (1 + p.spread * a)))))
      p.spread /= 1 + p.spread * a
    }
  }

  /** A spot counts as sure while details once seen together with it still fit. After a long look
   *  elsewhere it can seem to be where it isn't, until the place around it is recognised. */
  confirm(spot) {
    const { o } = this
    const [u, v, z] = this.see(spot)
    spot.inView = z > 0 && u > -0.1 * this.w && u < 1.1 * this.w && v > -0.1 * this.h && v < 1.1 * this.h
    if (!spot.inView) { spot.run = 5; return } // doubtful at once if it comes back in the wrong place
    let fits = 0, close = 0
    for (let i = 0; i < o.n; i++) {
      if (o.chi[i] > 9 || !spot.friends.has(o.point[i])) continue
      fits++
      close += beside(o.z[i * 2] - u, o.z[i * 2 + 1] - v)
    }
    if (spot.sure) spot.usual += (close - spot.usual) * 0.05
    const good = fits >= Math.min(5, 0.3 * this.inside) && close >= (spot.sure ? 0.1 : 0.25) * Math.min(spot.usual, 12)
    if (good === spot.sure) { spot.run = 0; return }
    if (++spot.run <= (good ? 2 : 5)) return
    const a = this.seen(spot)
    spot.sure = good
    spot.run = 0
    const b = this.seen(spot)
    const gap = a.map((x, i) => x - b[i])
    if (this.sensed && Math.hypot(...gap) < 0.2 * b[2]) gap.forEach((x, i) => { spot.ease[i] += x })
    else spot.ease.fill(0)
  }

  /** Where a spot is in the latest picture, and how far away. */
  see(spot) {
    const { R, C, focal: f } = this
    const [x, y, z] = this.where(spot).map((c, i) => c - C[i])
    const pz = R[6] * x + R[7] * y + R[8] * z
    return [f * (R[0] * x + R[1] * y + R[2] * z) / pz + this.cx, f * (R[3] * x + R[4] * y + R[5] * z) / pz + this.cy, pz]
  }

  /** From a rough guess to an exact place, or null when too little fits. */
  settle(guess, stiff, points = this.points, pictures = this.pictures) {
    const R = guess.R.slice()
    const C = guess.C.slice()
    const at = this.at ??= {}
    let seen = points.filter((p) => this.aim(p, R, C, at))
    if (seen.length < 6) return null
    if (seen.length > MOST) seen = seen.sort((a, b) => b.worth - a.worth).slice(0, MOST)
    // Big details first, over a wide area, then everything, exactly.
    const n1 = this.search(seen, pictures, R, C, 2, 1, 6, 0.6)
    if (n1 < 6) return null
    this.fit(R, C, guess, stiff, [100, 50, 25, 16, 16])
    this.search(seen, pictures, R, C, 1, 0, 2.5, 0.65)
    const inside = this.fit(R, C, guess, stiff, [36, 16, 9, 9, 9])
    const { o } = this
    this.tried = seen.length
    // Details that have proved themselves count for more than new ones, which may be on something that moves.
    let sound = 0, all = 0
    for (const p of seen) all += trust(p)
    for (let i = 0; i < o.n; i++) if (o.chi[i] < 9) sound += trust(o.point[i])
    const share = sound / all
    if (inside < 6 || inside < 0.3 * o.n || share < 0.2) return null
    if (Math.min(...this.sure) < 2e4) return null // could still be turned half a degree or more either way
    for (let i = 0; i < o.n; i++) if (o.chi[i] < 9) o.point[i].fits = true
    return { R, C, inside, share }
  }

  /** Lost: finds its place again by comparing a picture with the views it kept. */
  * recover() {
    const { pictures, sensed } = this
    const guess = sensed ?? this.R.slice()
    const near = (R) => !sensed || apart(R, sensed) < 0.3
    let best = null
    for (const v of this.views) {
      if (sensed && apart(v.R, sensed) > 0.9) continue
      if (this.late()) yield
      const R = mul(guess, flip(v.R))
      const far = Math.hypot(...turned(R))
      for (const start of far < 0.5 && far > 0.02 ? [R, same()] : [same()]) {
        const { like, rest } = spin(v.pictures, pictures, this.focal, start, this.noise, [3])
        if (like > 0.6 && rest < (best?.rest ?? 1e9)) best = { rest, R: start, view: v }
      }
    }
    let place = best && this.settle({ R: square(mul(best.R, best.view.R)), C: best.view.C.slice() }, [100, 100], this.points, pictures)
    if (!place || !near(place.R)) {
      // Then by its details.
      const view = { pictures, seen: [], R: same(), C: new Float64Array(3) }
      yield
      const { points } = this
      this.points = []
      this.pickDetails(view)
      this.remember(view)
      this.points = points
      const found = yield* this.recall(view, this.views)
      place = found && near(found.R) && this.settle(found, [100, 100], this.points, pictures)
      if (!place) return
    }
    this.R = place.R
    this.C = place.C
    this.base = { pictures, R: place.R.slice() }
    this.weak = 0
    this.state = 'ok'
    this.keep = false
  }

  /** Compares the details of a view with those of others. Returns the place it must have been taken from. */
  * recall(view, others) {
    const { focal: f, cx, cy, o } = this
    const { looks: a, known } = view
    const ray = ({ u, v }) => { const x = (u - cx) / f, y = (v - cy) / f, l = 1 / Math.hypot(x, y, 1); return [x * l, y * l, l] }
    let best = null
    for (const old of others) {
      if (this.late()) yield
      const b = old.looks
      const pairs = []
      for (let i = 0; i < known.length; i++) {
        let one = 99, two = 99, at = -1
        const a0 = a[i * 4], a1 = a[i * 4 + 1], a2 = a[i * 4 + 2], a3 = a[i * 4 + 3]
        for (let j = 0; j < old.known.length; j++) {
          const d = ones(a0 ^ b[j * 4]) + ones(a1 ^ b[j * 4 + 1]) + ones(a2 ^ b[j * 4 + 2]) + ones(a3 ^ b[j * 4 + 3])
          if (d < one) {
            // A neighbour of the best one looks much the same, and doesn't count as second best.
            if (at < 0 || Math.hypot(old.known[at].u - old.known[j].u, old.known[at].v - old.known[j].v) > 20) two = one
            one = d; at = j
          } else if (d < two && Math.hypot(old.known[at].u - old.known[j].u, old.known[at].v - old.known[j].v) > 20) two = d
        }
        if (one < 26 && one < two * 0.8) pairs.push([ray(known[i]), ray(old.known[at]), i, at])
      }
      if (pairs.length < 8 || pairs.length < (best?.n ?? 0)) continue
      // Two pairs fix a turn. Keep the turn that most of the others agree with.
      let top = { n: 0 }
      const near = 14 / f
      for (let t = 0; t < 150; t++) {
        const p = pairs[(t * 7919) % pairs.length], q = pairs[(t * 104729 + 31 * t + 1) % pairs.length]
        const R = twist(p[1], q[1], p[0], q[0])
        if (!R) continue
        let n = 0
        for (const [x, y] of pairs) if ((R[0] * y[0] + R[1] * y[1] + R[2] * y[2] - x[0]) ** 2 + (R[3] * y[0] + R[4] * y[1] + R[5] * y[2] - x[1]) ** 2 + (R[6] * y[0] + R[7] * y[1] + R[8] * y[2] - x[2]) ** 2 < near * near) n++
        if (n > top.n) top = { n, R }
      }
      if (top.n >= 8 && top.n > 0.3 * pairs.length && top.n > (best?.n ?? 0)) best = { n: top.n, R: top.R, pairs, old }
    }
    if (!best) return null
    // Then the exact turn and place, from where those details are in the room.
    const { old, pairs } = best
    const R = square(mul(best.R, old.R)), C = old.C.slice()
    o.n = 0
    for (const [, , i, j] of pairs) {
      const { point: p } = old.known[j], k = o.n++
      o.point[k] = p
      for (let m = 0; m < 3; m++) { o.d[k * 3 + m] = p.d[m]; o.q[k * 3 + m] = p.view.C[m] }
      o.far[k] = p.far; o.spread[k] = p.spread
      o.z[k * 2] = known[i].u; o.z[k * 2 + 1] = known[i].v
      o.s[k * 3] = o.s[k * 3 + 2] = 4; o.s[k * 3 + 1] = 0
    }
    const inside = this.fit(R, C, { R: R.slice(), C: C.slice() }, [30, 4], [60, 30, 15, 9, 9])
    return inside >= 8 ? { R, C, inside } : null
  }

  answer() {
    return { ok: this.state === 'ok' && !this.weak, state: this.state, R: this.R, C: this.C, focal: this.focal, inside: this.inside ?? 0 }
  }

  // ---- learning the room ----

  /** The slower work: keeping views, working out how far away things are, and finding its place again.
   *  Does a few milliseconds of it and says whether there is more, so that it fits in between pictures. */
  think() {
    if (this.keep) {
      this.keep = false
      this.judge()
      if (!this.job && this.wanted()) { this.addView(); this.job = this.learn(this.views.at(-1)) }
    } else if (this.job) {
      const spots = [...this.spots.values()]
      const was = spots.map((s) => this.seen(s))
      const { focal } = this
      // What it learns moves the newest view a little, and the camera goes along with it.
      const { R, C } = this.views.at(-1)
      const r = mul(this.R, flip(R))
      const d = [0, 1, 2].map((i) => R[i * 3] * (this.C[0] - C[0]) + R[i * 3 + 1] * (this.C[1] - C[1]) + R[i * 3 + 2] * (this.C[2] - C[2]))
      this.until = performance.now() + STEP
      this.moved = false
      if (this.job.next().done) this.job = null
      if (this.moved) {
        const v = this.views.at(-1)
        this.R = square(mul(r, v.R))
        for (let i = 0; i < 3; i++) this.C[i] = v.C[i] + v.R[i] * d[0] + v.R[3 + i] * d[1] + v.R[6 + i] * d[2]
        // The picture itself has the last word on where the camera is among what is now known.
        const here = this.state === 'ok' && !this.weak && this.settle({ R: this.R, C: this.C }, [4e3, 600])
        if (here) { this.R = here.R; this.C = here.C }
        this.base.R = this.R.slice()
        // Lights in view glide to their corrected places on the screen.
        const zoom = focal / this.focal
        spots.forEach((s, k) => {
          const now = this.seen(s)
          if (s.sure && s.inView) for (let i = 0; i < 3; i++) s.ease[i] += was[k][i] * (i < 2 ? zoom : 1) - now[i]
          else s.ease.fill(0)
        })
      }
    }
    return !!this.job
  }

  /** Time for the next picture? */
  late() { return performance.now() > this.until }

  * learn(now) {
    yield* this.adjust()
    yield* this.revisit(now)
    this.tidy()
  }

  /** Finishes what it was working on. */
  finish() { while (this.job) this.think() }

  /** Drops details that keep being somewhere else: reflections, people, fans. */
  judge() {
    for (const p of this.points) {
      if (p.tried !== this.time) continue
      if (p.fits) { p.hits++; p.run = 0 } else { p.misses++; p.run++ }
    }
    this.points = this.points.filter((p) => !(p.misses > 5 && p.misses > p.hits) && !(p.run > 40))
  }

  wanted() {
    if (!this.views.length) return true
    const { R, C } = this
    let near = 1e9
    for (const v of this.views) {
      const t = Math.hypot(...turned(mul(R, flip(v.R))))
      const m = Math.hypot(C[0] - v.C[0], C[1] - v.C[1], C[2] - v.C[2]) * NEAR
      near = Math.min(near, Math.hypot(t / 0.16, m / 0.05))
    }
    this.waited = (this.waited ?? 0) + 1
    if (near > 1 && this.waited > 2) return true
    if (this.waited > 4 && [...this.spots.values()].some((s) => !s.sure && s.inView)) return true
    return this.inside < 40 && near > 0.35 && this.waited > 6
  }

  addView() {
    this.waited = 0
    const { o } = this
    const view = { id: this.nextView++, R: this.R.slice(), C: this.C.slice(), sensed: this.sensed, pictures: this.pictures, seen: [] }
    for (let i = 0; i < o.n; i++) {
      if (o.chi[i] > 16) continue
      view.seen.push(this.sighting(i))
    }
    this.views.push(view)
    this.noise = grain(this.pictures[0])
    this.pickDetails(view)
    this.remember(view)
  }

  remember(view) {
    const { pictures } = view
    const known = view.seen.map(({ point, u, v }) => ({ point, u, v }))
    for (const p of this.points) if (p.view === view) known.push({ point: p, u: p.u, v: p.v })
    view.known = known
    view.looks = new Int32Array(known.length * 4)
    for (const spot of this.spots.values()) if (spot.sure && spot.inView) for (const k of known) spot.friends.add(k.point)
    known.forEach((k, i) => looks(pictures, k.u, k.v, k.point.level, view.looks, i * 4))
  }

  sighting(i) {
    const { o } = this
    return { point: o.point[i], u: o.z[i * 2], v: o.z[i * 2 + 1], s0: o.s[i * 3], s1: o.s[i * 3 + 1], s2: o.s[i * 3 + 2], view: null }
  }

  /** Takes in new details where there are none yet. */
  pickDetails(view) {
    const { w, h, focal: f, cx, cy, noise } = this
    const cols = Math.ceil(w / CELL)
    const rows = Math.ceil(h / CELL)
    const taken = new Uint8Array(cols * rows)
    const at = {}
    const known = []
    for (const p of this.points) {
      if (!this.aim(p, view.R, view.C, at)) continue
      if (p.tried === this.time && !p.fits) continue
      taken[Math.floor(at.v / CELL) * cols + Math.floor(at.u / CELL)] = 1
      known.push([at.u, at.v, this.depthFrom(p, view), p.spread / (p.far * p.far)])
    }
    const best = Array.from({ length: cols * rows }, () => null)
    for (let l = 0; l < 3; l++) {
      const { w: W, h: H, d } = view.pictures[l]
      const k = 1 << l
      const quiet = (NN / 2) * (noise / k) ** 2 // what grain alone would give
      const least = 60 * noise * noise + 60
      const xx = new Float32Array(W * H), xy = new Float32Array(W * H), yy = new Float32Array(W * H)
      for (let y = 1; y < H - 1; y++) {
        for (let x = 1; x < W - 1; x++) {
          const i = y * W + x
          const gx = (d[i + 1] - d[i - 1]) * 0.5, gy = (d[i + W] - d[i - W]) * 0.5
          xx[i] = gx * gx; xy[i] = gx * gy; yy[i] = gy * gy
        }
      }
      const [sx, sm, sy] = [xx, xy, yy].map((a) => boxes(a, W, H))
      const edge = N / 2 + 2
      for (let y = edge; y < H - edge; y++) {
        for (let x = edge; x < W - edge; x++) {
          const u = (x + 0.5) * k - 0.5, v = (y + 0.5) * k - 0.5
          const cell = Math.floor(v / CELL) * cols + Math.floor(u / CELL)
          if (taken[cell]) continue
          const i = y * W + x
          const half = (sx[i] + sy[i]) / 2, gap = Math.sqrt(((sx[i] - sy[i]) / 2) ** 2 + sm[i] * sm[i])
          const strong = half + gap - quiet
          if (strong < least) continue
          const score = (Math.max(half - gap - quiet, 0) + 0.12 * strong) * (1 - 0.12 * l)
          if (score > (best[cell]?.score ?? 0)) best[cell] = { score, u, v, l }
        }
      }
    }
    for (const b of best) {
      if (!b) continue
      // As far away as what's around it, until it has been seen from elsewhere.
      let sum = 0.15 * NEAR, weight = 0.15
      for (const [u, v, far, unsure] of known) {
        const k = Math.exp(-((u - b.u) ** 2 + (v - b.v) ** 2) / 3200) / (0.02 + unsure)
        sum += far * k * 0.05
        weight += k * 0.05
      }
      const far = Math.min(4, Math.max(0.05, sum / weight))
      const p = { view, u: b.u, v: b.v, level: b.l, far, far0: far, spread: (UNSURE * far) ** 2, spread0: (UNSURE * far) ** 2, worth: b.score, hits: 0, misses: 0, run: 0, known: 0, patches: [], d: null }
      this.place(p)
      this.points.push(p)
    }
  }

  place(p) {
    const x = (p.u - this.cx) / this.focal
    const y = (p.v - this.cy) / this.focal
    const { R } = p.view
    p.d = [R[0] * x + R[3] * y + R[6], R[1] * x + R[4] * y + R[7], R[2] * x + R[5] * y + R[8]]
  }

  /** One over how far in front of a view a detail is. */
  depthFrom(p, { R, C }) {
    const m = p.view.C
    const z = R[6] * (p.d[0] + p.far * (m[0] - C[0])) + R[7] * (p.d[1] + p.far * (m[1] - C[1])) + R[8] * (p.d[2] + p.far * (m[2] - C[2]))
    return p.far / Math.max(z, 0.05)
  }

  /** Works out views, distances and the camera's own angle together, so they agree as well as possible.
   *  Moves the views that share most with the newest one, or every view. */
  * adjust(rounds = 5, every = false) {
    const newest = this.views.at(-1)
    const first = this.views[0]
    const all = new Set(this.points)
    const shared = new Map()
    const mine = new Set()
    for (const v of this.views) v.seen = v.seen.filter((s) => all.has(s.point))
    for (const { point } of newest.seen) { mine.add(point); shared.set(point.view, (shared.get(point.view) ?? 0) + 1) }
    for (const v of this.views) for (const s of v.seen) if (mine.has(s.point)) shared.set(v, (shared.get(v) ?? 0) + 1)
    // The first view never moves.
    const work = this.views.filter((v) => v !== first && (every || v === newest || shared.get(v) > 5))
      .sort((a, b) => (b === newest) - (a === newest) || (shared.get(b) ?? 0) - (shared.get(a) ?? 0)).slice(0, every ? VIEWS : WINDOW)
    for (const v of this.views) v.slot = -1
    work.forEach((v, i) => { v.slot = i * 6 })
    const n = work.length * 6 + 1
    const F = n - 1 // the camera's angle comes last
    const by = new Map()
    let count = 0
    for (const v of this.views) {
      for (const s of v.seen) {
        const { point } = s
        if (point.view === v || (v.slot < 0 && point.view.slot < 0)) continue
        s.view = v
        const l = by.get(point)
        if (l) l.push(s); else by.set(point, [s])
        count++
      }
    }
    if (count < 12) return
    const points = [...by.keys()]
    // First guesses of distance are mostly wrong together, not one by one: a whole wall is nearer than
    // thought. So what is already known about some details of a view moves the guess for the rest.
    const shift = new Map()
    for (const p of points) {
      const m = shift.get(p.view) ?? [0, 2]
      m[0] += p.known * Math.log(p.far / p.far0)
      m[1] += p.known
      shift.set(p.view, m)
    }
    for (const p of points) { const [a, b] = shift.get(p.view); p.mid = p.far0 * Math.exp(a / b); p.tight = 1 / (UNSURE * p.mid) ** 2 }
    const save = () => ({ f: this.focal, v: work.map((v) => [v.R, v.C.slice()]), p: points.map((p) => p.far) })
    const load = (k) => { this.focal = k.f; work.forEach((v, i) => { v.R = k.v[i][0]; v.C = k.v[i][1].slice() }); points.forEach((p, i) => { p.far = k.p[i] }) }
    const A = new Float64Array(n * n), g = new Float64Array(n), col = new Float64Array(n)
    const ju = new Float64Array(14), jv = new Float64Array(14), at = new Int32Array(13).fill(F)
    const steps = points.map(() => ({ q: 0, h: 1, h0: 0, hh: 1, at: null, col: null }))
    let last = Infinity, damp = 1e-3, kept = null, known = 0
    const before = save()
    for (let it = 0; it <= rounds; it++) {
      A.fill(0)
      g.fill(0)
      let cost = 0
      const f = this.focal
      for (let k = 0; k < points.length; k++) {
        if (k % 128 === 0 && this.late()) {
          // Meanwhile, everyone else sees things as they were.
          const trial = save()
          load(before)
          yield
          load(trial)
        }
        const p = points[k]
        const { view: h, far } = p
        const H = h.R, hC = h.C, hs = h.slot
        const bx = (p.u - this.cx) / f, by_ = (p.v - this.cy) / f
        const d0 = H[0] * bx + H[3] * by_ + H[6], d1 = H[1] * bx + H[4] * by_ + H[7], d2 = H[2] * bx + H[5] * by_ + H[8]
        // turning the view it was first seen in moves its ray by ray × turn; the camera's angle by -ray
        const a0 = H[3] - by_ * H[6], a1 = H[4] - by_ * H[7], a2 = H[5] - by_ * H[8]
        const b0 = bx * H[6] - H[0], b1 = bx * H[7] - H[1], b2 = bx * H[8] - H[2]
        const c0 = by_ * H[0] - bx * H[3], c1 = by_ * H[1] - bx * H[4], c2 = by_ * H[2] - bx * H[5]
        const f0 = -(H[0] * bx + H[3] * by_), f1 = -(H[1] * bx + H[4] * by_), f2 = -(H[2] * bx + H[5] * by_)
        const e0 = (p.mid - far) ** 2 * p.tight / 4
        const h0 = p.tight / (1 + e0)
        let hh = h0, hg = (p.mid - far) * h0
        cost += 4 * Math.log1p(e0)
        const touched = [F]
        if (hs >= 0) for (let j = 0; j < 6; j++) touched.push(hs + j)
        for (const s of by.get(p)) {
          const { R, C, slot } = s.view
          const mx = hC[0] - C[0], my = hC[1] - C[1], mz = hC[2] - C[2]
          const x = d0 + far * mx, y = d1 + far * my, z = d2 + far * mz
          const pz = R[6] * x + R[7] * y + R[8] * z
          if (pz < 0.1) { cost += 50; continue }
          const iz = 1 / pz, X = (R[0] * x + R[1] * y + R[2] * z) * iz, Y = (R[3] * x + R[4] * y + R[5] * z) * iz
          const eu = s.u - f * X - this.cx, ev = s.v - f * Y - this.cy
          const det = 1 / (s.s0 * s.s2 - s.s1 * s.s1), a = s.s2 * det, b = -s.s1 * det, c = s.s0 * det
          const chi = eu * (a * eu + b * ev) + ev * (b * eu + c * ev)
          const w = 1 / (1 + chi / 9)
          cost += 9 * Math.log1p(chi / 9)
          const q = f * iz
          const r0 = q * (R[0] - X * R[6]), r1 = q * (R[1] - X * R[7]), r2 = q * (R[2] - X * R[8])
          const t0 = q * (R[3] - Y * R[6]), t1 = q * (R[4] - Y * R[7]), t2 = q * (R[5] - Y * R[8])
          // this view: turn, then place
          ju[0] = -f * X * Y; ju[1] = f * (1 + X * X); ju[2] = -f * Y; ju[3] = -far * r0; ju[4] = -far * r1; ju[5] = -far * r2
          jv[0] = -f * (1 + Y * Y); jv[1] = f * X * Y; jv[2] = f * X; jv[3] = -far * t0; jv[4] = -far * t1; jv[5] = -far * t2
          // the view it was first seen in
          ju[6] = r0 * a0 + r1 * a1 + r2 * a2; ju[7] = r0 * b0 + r1 * b1 + r2 * b2; ju[8] = r0 * c0 + r1 * c1 + r2 * c2; ju[9] = far * r0; ju[10] = far * r1; ju[11] = far * r2
          jv[6] = t0 * a0 + t1 * a1 + t2 * a2; jv[7] = t0 * b0 + t1 * b1 + t2 * b2; jv[8] = t0 * c0 + t1 * c1 + t2 * c2; jv[9] = far * t0; jv[10] = far * t1; jv[11] = far * t2
          // the camera's angle, as a share of itself, and how far away the detail is
          ju[12] = f * X + r0 * f0 + r1 * f1 + r2 * f2; ju[13] = r0 * mx + r1 * my + r2 * mz
          jv[12] = f * Y + t0 * f0 + t1 * f1 + t2 * f2; jv[13] = t0 * mx + t1 * my + t2 * mz
          const la = w * (a * ju[13] + b * jv[13]), lb = w * (b * ju[13] + c * jv[13])
          hh += la * ju[13] + lb * jv[13]
          hg += la * eu + lb * ev
          for (let j = 0; j < 6; j++) { at[j] = slot < 0 ? -1 : slot + j; at[6 + j] = hs < 0 ? -1 : hs + j }
          if (slot >= 0) for (let j = 0; j < 6; j++) touched.push(slot + j)
          for (let j = 0; j < 13; j++) {
            const J = at[j]
            if (J < 0) continue
            const ka = w * (a * ju[j] + b * jv[j]), kb = w * (b * ju[j] + c * jv[j])
            g[J] += ka * eu + kb * ev
            col[J] += ka * ju[13] + kb * jv[13]
            for (let i = 0; i < 13; i++) { const I = at[i]; if (I >= 0 && I <= J) A[J * n + I] += ka * ju[i] + kb * jv[i] }
          }
        }
        // Distances drop out of the sums one by one, which keeps them small.
        const h1 = hh * (1 + damp)
        const st = steps[k]
        st.q = hg / h1; st.h = h1; st.h0 = h0; st.hh = hh; st.at = touched
        const c = st.col = touched.map((J) => col[J])
        for (let j = 0; j < c.length; j++) {
          const J = touched[j]
          const q = c[j] / h1
          g[J] -= q * hg
          for (let i = 0; i < c.length; i++) if (touched[i] <= J) A[J * n + touched[i]] -= q * c[i]
          col[J] = 0
        }
      }
      const wide = Math.log(f / this.focal0)
      cost += wide * wide * this.keen
      if (cost > last) {
        // Worse: go back and take a smaller step.
        load(kept)
        damp *= 10
        if (damp > 1) break
        last = Infinity
        continue
      }
      if (it === rounds || last - cost < 1e-3 * cost) break
      last = cost
      kept = save()
      A[F * n + F] += this.keen
      g[F] -= this.keen * wide
      for (let j = 0; j < n; j++) A[j * n + j] = A[j * n + j] * (1 + damp) + (j === F ? 0 : j % 6 < 3 ? 10 : 1)
      if (!solve(A, g, n)) { load(kept); break }
      known = A[F * n + F] ** 2 // how sure it now is of the camera's angle
      work.forEach((v, i) => {
        v.R = square(mul(turning(g[i * 6], g[i * 6 + 1], g[i * 6 + 2]), v.R))
        for (let j = 0; j < 3; j++) v.C[j] += g[i * 6 + 3 + j]
      })
      this.focal = Math.min(this.long, Math.max(this.short, f * Math.exp(Math.max(-0.1, Math.min(0.1, g[F])))))
      for (let k = 0; k < points.length; k++) {
        const p = points[k], { q, h, at: t, col: c } = steps[k]
        let d = q
        for (let j = 0; j < c.length; j++) d -= (c[j] * g[t[j]]) / h
        p.far = Math.min(6, Math.max(0.02, p.far + Math.max(-0.5 * p.far, Math.min(p.far, d))))
      }
      damp = Math.max(damp / 5, 1e-6)
    }
    // The camera's angle is an average over everything seen: in time it hardly moves, whatever comes by.
    if (known > this.keen) {
      const more = (known - this.keen) * (0.01)
      this.focal0 *= Math.exp(Math.min(1, (more / (this.keen + more)) * (known / (known - this.keen))) * Math.log(this.focal / this.focal0))
      this.keen = Math.min(this.keen + more, 1e5)
    }
    this.moved = true
    points.forEach((p, k) => { const { hh, h0 } = steps[k]; p.spread = Math.min(p.spread0, 3 / hh); p.known = 1 - h0 / hh })
    for (const p of this.points) this.place(p)
  }

  // ---- coming back to a place seen before ----

  /** Notices when the newest view shows something seen long ago, and pulls the views in between straight. */
  * revisit(now) {
    if (this.views.length < 8) return false
    const near = new Set(this.views.slice(-6))
    for (const { point } of now.seen) near.add(point.view)
    // Only views that look roughly the same way. Its sense of direction never goes further wrong than that.
    const towards = now.sensed ?? now.R
    const facing = (o) => o.R[6] * towards[6] + o.R[7] * towards[7] + o.R[8] * towards[8]
    const others = this.views.filter((v) => !near.has(v) && facing(v) > 0.7).sort((a, b) => facing(b) - facing(a)).slice(0, 10)
    if (!others.length) return false
    const around = (v) => { const i = this.views.indexOf(v); const s = new Set(this.views.slice(Math.max(0, i - 3), i + 4).filter((o) => !near.has(o))); return this.points.filter((p) => s.has(p.view)) }
    const good = (p) => p && p.inside >= 24 && p.share >= 0.4
    let best = null, place = null
    for (const v of others) {
      if (this.late()) yield
      const hint = now.sensed && mul(now.sensed, flip(v.R))
      for (const R of hint && apart(hint, same()) < 0.6 ? [hint, same()] : [same()]) {
        const { like, rest } = spin(v.pictures, now.pictures, this.focal, R, this.noise, [3])
        if (like > 0.8 && rest < (best?.rest ?? 1e9)) best = { v, R, rest }
      }
    }
    if (best) place = this.settle({ R: square(mul(best.R, best.v.R)), C: best.v.C.slice() }, [100, 100], around(best.v), now.pictures)
    let v = best?.v
    if (!good(place)) {
      // Not from the same spot, perhaps. Compare details instead.
      const guess = yield* this.recall(now, others)
      if (!guess) return false
      v = others.reduce((a, b) => (Math.hypot(...turned(mul(b.R, flip(guess.R)))) < Math.hypot(...turned(mul(a.R, flip(guess.R)))) ? b : a))
      place = this.settle(guess, [100, 100], around(v), now.pictures)
      if (!good(place)) return false
    }
    const i = this.views.indexOf(v)
    const { o } = this
    for (let k = 0; k < o.n; k++) if (o.chi[k] < 9) now.seen.push(this.sighting(k))
    // Spread the correction along the way, so that nothing jumps.
    const from = i + 4 < this.views.length - 1 ? i + 4 : i + 1
    const way = [0]
    this.homed = (this.homed ?? 0) + 1
    for (let k = from; k < this.views.length; k++) way.push(way.at(-1) + Math.hypot(...turned(mul(this.views[k].R, flip(this.views[k - 1].R)))) + 0.02)
    const W = mul(flip(place.R), now.R)
    const t = turned(W)
    const pivot = this.views[from - 1].C.slice()
    const end = [0, 1, 2].map((j) => place.C[j] - pivot[j] - (W[j * 3] * (now.C[0] - pivot[0]) + W[j * 3 + 1] * (now.C[1] - pivot[1]) + W[j * 3 + 2] * (now.C[2] - pivot[2])))
    for (let k = from; k < this.views.length; k++) {
      const s = Math.min(1, way[k - from + 1] / way[this.views.indexOf(now) - from + 1])
      const view = this.views[k]
      const w = turning(t[0] * s, t[1] * s, t[2] * s)
      const d = [0, 1, 2].map((j) => view.C[j] - pivot[j])
      view.R = square(mul(view.R, flip(w)))
      for (let j = 0; j < 3; j++) view.C[j] = pivot[j] + w[j * 3] * d[0] + w[j * 3 + 1] * d[1] + w[j * 3 + 2] * d[2] + s * end[j]
    }
    for (const p of this.points) this.place(p)
    this.moved = true
    yield* this.adjust(8, true)
    return true
  }

  /** Forgets the view that adds least when there are too many. */
  tidy() {
    if (this.views.length <= VIEWS) return
    let worst = null
    for (let i = 1; i < this.views.length - 3; i++) {
      const v = this.views[i]
      if (v.held) continue
      const near = this.views.map((o) => (o === v ? 9 : Math.hypot(...turned(mul(v.R, flip(o.R)))) + Math.hypot(v.C[0] - o.C[0], v.C[1] - o.C[1], v.C[2] - o.C[2]) * NEAR * 2)).sort((a, b) => a - b)
      // Views around a light are worth more: that's where it has to be found again.
      const home = this.views.some((o) => o.held && Math.hypot(...turned(mul(v.R, flip(o.R)))) < 0.5)
      const alone = (near[0] + near[1]) * (home ? 3 : 1)
      if (alone < (worst?.alone ?? 1e9)) worst = { v, alone }
    }
    if (!worst) return
    this.views = this.views.filter((v) => v !== worst.v)
    this.points = this.points.filter((p) => p.view !== worst.v)
  }

  // ---- spots where lights hang ----

  /** Marks a spot in the latest picture. It keeps its place in the room from then on. */
  mark(id, u, v) {
    this.finish()
    if (this.views.at(-1)?.pictures !== this.pictures) {
      const here = this.points.length && this.settle({ R: this.R, C: this.C }, [4e3, 600])
      if (here) { this.R = here.R; this.C = here.C; this.base.R = here.R.slice() } else this.o.n = 0
      this.addView()
    }
    this.keep = false
    const view = this.views.at(-1)
    view.held = true
    const spot = { view, u, v, far: 0, near: 0, ease: [0, 0, 0], sure: true, usual: 0, inView: true, run: 0, friends: new Set(view.known.map((k) => k.point)) }
    for (const k of view.known) spot.usual += beside(k.u - u, k.v - v)
    this.spots.set(id, spot)
    this.measure(spot)
    spot.first = spot.near = spot.far
    return spot
  }

  /** How far away the surface behind a spot is, going by the details around it, the nearest ones most. */
  measure(spot) {
    const { view, u, v } = spot
    const at = {}
    const near = []
    for (const p of this.points) {
      if (!this.aim(p, view.R, view.C, at)) continue
      const d2 = (at.u - u) ** 2 + (at.v - v) ** 2
      const k = (Math.exp(-d2 / 400) + 0.06 * Math.exp(-d2 / 4500)) * (0.01 / (0.01 + p.spread / (p.far * p.far)))
      if (k > 1e-5) near.push([this.depthFrom(p, view), k])
    }
    // Start from the middle one, so that things in front or behind don't count.
    near.sort((a, b) => a[0] - b[0])
    let half = near.reduce((s, [, k]) => s + k, 0) / 2
    let far = near.find(([, k]) => (half -= k) <= 0)?.[0] ?? NEAR
    for (let it = 0; it < 4; it++) {
      let sum = NEAR * 1e-4, weight = 1e-4
      for (const [d, k] of near) { const q = k / (1 + ((d - far) / (0.12 * far)) ** 2); sum += d * q; weight += q }
      far = sum / weight
    }
    spot.far = far
  }

  /** Which way the camera faces, as far as this spot is concerned. */
  facingFor(spot) { return (spot.sure && !this.weak) || !this.sensed ? this.R : this.sensed }

  /** How the camera has turned since a spot was marked. */
  since(spot) { return mul(this.facingFor(spot), flip(spot.view.R)) }

  /** The angle between two views. */
  apart(a, b) { return apart(a.R, b.R) }

  /** Where to draw a spot: its place seen from the camera, across, down and forward. Until the place
   *  around it has been recognised, a phone's sensor is the better judge of where that is. */
  seen(spot) {
    const { C } = this
    const R = this.facingFor(spot)
    const [x, y, z] = this.where(spot, spot.near).map((c, i) => c - C[i])
    return [0, 3, 6].map((i, k) => R[i] * x + R[i + 1] * y + R[i + 2] * z + spot.ease[k])
  }

  /** Where a spot is in the world now. */
  where(spot, far = spot.far) {
    const x = (spot.u - this.cx) / this.focal
    const y = (spot.v - this.cy) / this.focal
    const { R, C } = spot.view
    return [0, 1, 2].map((i) => C[i] + (R[i] * x + R[3 + i] * y + R[6 + i]) / far)
  }
}

/** Adds up every N by N square, ready for the patch centred there. */
function boxes(a, w, h) {
  const across = new Float32Array(w * h)
  const out = new Float32Array(w * h)
  const r = N / 2
  for (let y = 0; y < h; y++) {
    let s = 0
    for (let x = 0; x < w; x++) {
      s += a[y * w + x]
      if (x >= N) s -= a[y * w + x - N]
      if (x >= N - 1) across[y * w + x - r + 1] = s
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0
    for (let y = 0; y < h; y++) {
      s += across[y * w + x]
      if (y >= N) s -= across[(y - N) * w + x]
      if (y >= N - 1) out[(y - r + 1) * w + x] = s
    }
  }
  return out
}
