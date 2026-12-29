// Runs the tracker beside the page, so that working out the room never holds up the picture.
//
// In:  start { width, height, focal }, picture { id, time, pixels, turns }, hang { light, call, id, x, y, kind }, drop { light }
// Out: { awake } once it's ready, then for every picture how the camera sees the room: { id, state, focal, grip, dark, up, lights }.
// Axes are the camera's: x right, y down, z forward. A light's distance is given as if its spot were
// 2.4 m from where it was hung, because one camera can't tell a big room from a small one.
import { Compass, Tracker } from './track.js'
import { edges, planes, stand, upright, wallAt } from './upright.js'

const AWAY = 2.4
const VIEWS = 6 // views whose straight edges tell what is upright
const ENOUGH = 12 // details it takes to hold a light

let tracker = null
let compass = new Compass()
let faced = null // which way the phone faced in the latest picture, if a sensor says
const recent = [] // where the camera was in the last few pictures
const lights = new Map()

const cam = (focal = tracker.focal) => ({ focal, cx: tracker.cx, cy: tracker.cy })
const upNow = () => faced && [faced[1], faced[4], faced[7]]
const steady = () => tracker.state === 'ok' && !tracker.weak && tracker.inside >= ENOUGH
const flip = (a) => [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]]
const mul = (a, b) => {
  const o = []
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j])
  return o
}

const times = (a, [x, y, z]) => [0, 3, 6].map((i) => a[i] * x + a[i + 1] * y + a[i + 2] * z)

/** Colour pixels to grey ones, and how bright they are on the whole. */
function grey(pixels) {
  const c = new Uint8Array(pixels)
  const out = new Uint8Array(c.length / 4)
  let sum = 0
  for (let i = 0, j = 0; j < out.length; i += 4, j++) sum += out[j] = (c[i] * 77 + c[i + 1] * 150 + c[i + 2] * 29) >> 8
  return [out, sum / out.length]
}

const todo = {
  start({ width, height, focal }) {
    tracker = new Tracker(width, height, focal)
    compass = new Compass()
    faced = null
    recent.length = 0
  },

  picture({ id, time, pixels, turns }) {
    const [picture, bright] = grey(pixels)
    for (const t of turns) compass.add(t.time, t.R)
    const facing = compass.trusted ? compass.when(time) : null
    const turn = facing && faced && mul(facing, flip(faced))
    faced = facing
    const { state, R, C, focal, ok } = tracker.follow(picture, facing)
    if (facing && ok) compass.learn(time, R.slice())
    recent.push({ id, R: R.slice(), C: C.slice(), focal, facing })
    if (recent.length > 12) recent.shift()
    // Lights that have nothing to hold on to yet: the sensor keeps their direction.
    if (turn) for (const l of lights.values()) if (!l.spot) { l.ray = times(turn, l.ray); l.stand = mul(turn, l.stand) }
    const hung = [...lights.values()].some((l) => l.spot)
    if (state === 'lost' && !hung) again() // which costs nothing
    else if (steady()) for (const [light, l] of lights) if (!l.spot) hold(light, l)
    postMessage({ id, state: hung ? state : 'ok', focal, grip: ok ? tracker.inside ?? 0 : 0, dark: bright < 16, up: upNow(), lights: [...lights].map(see) })
    go()
  },

  hang({ light, call, id, x, y, kind }) {
    const was = lights.get(light)?.spot && tracker.see(lights.get(light).spot)
    todo.drop({ light })
    const then = recent.find((r) => r.id === id)
    const { focal } = then ?? tracker
    let ray = [(x - tracker.cx) / focal, (y - tracker.cy) / focal, 1]
    // Lost and asked to hang something here: then here is where the room starts.
    if (tracker.state === 'lost') again(was ? [x - was[0], y - was[1]] : [0, 0])
    // The tap was on a picture from a moment ago. Carry it over to the newest one.
    else if (then && steady()) {
      ray = times(tracker.R, times(flip(then.R), ray).map((v, i) => v + (then.C[i] - tracker.C[i]) / AWAY))
    } else if (then?.facing && faced) ray = times(mul(faced, flip(then.facing)), ray)
    const l = { call, kind, ray, focal: tracker.focal, spot: null, stand: stand(upNow() ?? upright([], ray, kind).up, null, ray), goal: null, sure: 0, wall: null }
    lights.set(light, l)
    if (!steady()) return
    hold(light, l)
    if (l.spot) l.stand = l.goal
  },

  drop({ light }) {
    const spot = lights.get(light)?.spot
    lights.delete(light)
    tracker?.spots.delete(light)
    if (spot && ![...lights.values()].some((l) => l.spot?.view === spot.view)) spot.view.held = false
  },
}

/** Starts afresh in the same room. Lights that hung somewhere come along: to where the sensor says
 *  they are, or else moved over the screen, but not out of it. */
function again(by = [0, 0]) {
  const { w, h, cx, cy, focal } = tracker
  for (const l of lights.values()) {
    if (!l.spot) continue
    const [x, y, z] = tracker.seen(l.spot).map((v) => v * l.spot.near * l.k)
    const most = (v, c) => Math.max(-0.8, Math.min(0.8, v / c)) * c / focal
    const on = focal / Math.max(z, 0.1)
    l.ray = faced ? [x, y, z] : [most(x * on + by[0], cx), most(y * on + by[1], cy), 1]
    l.stand = mul(tracker.since(l.spot), l.stand)
    l.spot = null
  }
  tracker = new Tracker(w, h, focal)
  recent.length = 0
  compass.seen.length = 0
}

/** Fixes a light to the room, where it is in the newest picture. If it's out of the picture, that has to wait. */
function hold(light, l) {
  const { w, h, cx, cy, focal } = tracker
  const [x, y, z] = l.ray
  const u = focal * x / z + cx, v = focal * y / z + cy
  if (!(z > 0) || u < -0.05 * w || u > 1.05 * w || v < -0.05 * h || v > 1.05 * h) return
  l.spot = tracker.mark(light, Math.min(w - 2, Math.max(1, u)), Math.min(h - 2, Math.max(1, v)))
  l.k = z // so that it looks as far away as before
  l.up = upNow()
  l.tries = 0
  straighten(l)
}

/** Works out how a light should stand on its spot, from what the room's straight edges say. */
function straighten(l) {
  const { view, u, v } = l.spot
  const ray = [(u - tracker.cx) / tracker.focal, (v - tracker.cy) / tracker.focal, 1]
  const turn = (o) => tracker.apart(o, view)
  const near = tracker.views.filter((o) => o === view || turn(o) < 1).sort((a, b) => turn(a) - turn(b))
  // Views from different places say more than ones from the same place.
  const chosen = near.filter((o, i) => i % Math.ceil(near.length / VIEWS) === 0)
  const list = chosen.flatMap((o) => {
    o.edges ??= edges(o.pictures[0], tracker.noise)
    return planes(o.edges, cam(), mul(o.R, flip(view.R)))
  })
  let up = l.up, wall = null, sure = 1
  if (up) { if (l.kind === 'wall') wall = wallAt(list, up, ray) } else ({ up, wall, sure } = upright(list, ray, l.kind))
  // Only a better answer changes it, or the light would keep swaying.
  if (!l.goal || sure > l.sure + 0.05 || (wall && !l.wall)) Object.assign(l, { goal: stand(up, wall, ray), sure, wall })
  l.tries++
  l.seen = tracker.nextView
  l.set = l.tries > 12 || (l.sure > 0.95 && (l.wall || l.kind === 'ceiling'))
}

/** Where a light is in the newest picture, and how it stands. */
function see([light, l]) {
  const { spot, call } = l
  const grow = l.focal / tracker.focal
  if (!spot) return { light, call, waiting: !faced, at: l.ray.map((x) => x * AWAY), stand: l.stand, grow, sure: true }
  // A better idea of what is upright is taken on gently.
  if (l.goal !== l.stand) {
    const m = l.stand.map((x, i) => x + (l.goal[i] - x) * 0.05)
    l.stand = stand([m[1], m[4], m[7]].map((x, _, a) => x / Math.hypot(...a)), [m[2], m[5], m[8]], [0, 0, 1])
  }
  const k = AWAY * spot.near * l.k
  return {
    light, call,
    at: tracker.seen(spot).map((x) => x * k),
    stand: mul(tracker.since(spot), l.stand),
    grow,
    sure: tracker.state === 'ok' ? spot.sure || !!tracker.sensed : !!tracker.sensed,
  }
}

// Learning goes on in short steps between pictures. A picture that comes in is dealt with first.
const between = new MessageChannel()
let asked = false
const go = () => { if (!asked) { asked = true; between.port2.postMessage(0) } }
between.port1.onmessage = () => {
  asked = false
  if (tracker.think()) return go()
  for (const l of lights.values()) {
    if (!l.spot || l.set || l.seen === tracker.nextView) continue
    straighten(l)
    return go()
  }
}

/** Goes through everything once with a made-up room, because code is slow the first time it runs. */
function warmUp() {
  const w = 320, h = 180, wide = w * 3
  const room = new Uint8Array(wide * h).fill(120)
  let r = 7
  const any = (n) => { r = (r * 16807) % 2147483647; return r % n }
  for (let k = 0; k < 500; k++) {
    const x0 = any(wide - 30), y0 = any(h - 20), a = 6 + any(24), b = 5 + any(15), c = 40 + any(170)
    for (let y = y0; y < y0 + b; y++) room.fill(c, y * wide + x0, y * wide + x0 + a)
  }
  const at = (x) => { const o = new Uint8Array(w * h); for (let y = 0; y < h; y++) o.set(room.subarray(y * wide + x, y * wide + x + w), y * w); return o }
  tracker = new Tracker(w, h, 266)
  const way = [...Array.from({ length: 40 }, (_, i) => i * 14), ...Array.from({ length: 14 }, () => 8)]
  way.forEach((x, i) => {
    tracker.follow(at(x))
    if (i === 3) todo.hang({ light: 0, x: 160, y: 60, kind: 'wall' })
    while (tracker.think());
  })
  todo.drop({ light: 0 })
  tracker = null
}

onmessage = ({ data }) => todo[data.type](data)
warmUp()
postMessage({ awake: true })
