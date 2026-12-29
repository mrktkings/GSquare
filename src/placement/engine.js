// Draws a room (live camera or photo) with lights in it, and lets them light the room. The same canvas
// also shows one light by itself, to turn all the way round.
//
// The room is a full-screen picture whose brightness is worked out per pixel from the "room light"
// setting plus whatever each light throws on the wall or ceiling around it. The lights are solid 3D
// models (lamp.js). With a live camera each one is fixed to a spot in the room (live.js finds out where
// that is in every picture), so you can walk around it, look away and come back. In a still picture it
// stands as the room's straight edges say it should (upright.js).
//
// The camera always sits in the middle, looking along -z. It's the lights that move.
import {
  CanvasTexture, Color, LinearFilter, MathUtils, Matrix4, Mesh, NoColorSpace, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, Quaternion, Scene, ShaderMaterial, SRGBColorSpace, Vector2, Vector3, Vector4, WebGLRenderer,
} from 'three'
import { COLOUR, Lamp, loadLamp, plainWall, sortGlass, surroundings } from './lamp.js'
import { Live } from './live.js'
import { edges, planes, stand, upright, wallAt } from './upright.js'

const MAX_BULBS = 30
export const MAX_LAMPS = 6
const DISTANCE = 2.4 // how far away a newly placed light is taken to be, in metres
const FOV = 60 // of a photo's longer side; close to a phone's main camera
const APPEAR = 220 // milliseconds for a light to fade in, or out when its place is lost
const SOLO_FOV = 24
const KEEP = 8 // models kept ready once they have been seen
const PICTURE = '#e9e4d9' // behind the little pictures on the angle buttons

const wallShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D room;
    uniform vec2 cover;        // crops the picture to fill the canvas
    uniform vec2 view;         // tan of half the camera angle, across and up
    uniform float ambient;
    uniform int bulbs;
    uniform vec4 bulb[${MAX_BULBS}];      // position seen from the camera, and strength
    uniform vec4 bulbColour[${MAX_BULBS}]; // and whether the glass is open at the top
    uniform vec4 wall[${MAX_BULBS}];      // the wall or ceiling that light is on: normal, and distance along it
    uniform vec4 back[${MAX_BULBS}];      // a wall some way behind a chandelier, or nothing
    uniform vec3 up[${MAX_BULBS}];        // which way that light stands
    varying vec2 vUv;
    ${COLOUR}
    // Light from bulb i on a surface.
    float falls(int i, vec3 n, vec3 spot) {
      vec3 gap = bulb[i].xyz - spot;
      float d2 = dot(gap, gap);
      float d = sqrt(d2);
      float lean = max(dot(gap, n), 0.0) / d;
      // An open glass throws more light up; the brass cup underneath holds some back.
      float high = dot(gap, up[i]) / -d;
      float throwUp = mix(1.0, 0.72 + 0.62 * smoothstep(-0.2, 0.95, high) - 0.42 * smoothstep(0.55, 0.98, -high), bulbColour[i].w);
      // A soft floor stops the light ending abruptly on other surfaces.
      return lean * throwUp * 0.035 / (d2 + 0.016) + 0.012 / (d2 + 0.5);
    }
    void main() {
      vec2 at = (vUv - 0.5) * cover + 0.5;
      vec3 surface = toLinear(texture2D(room, at).rgb);
      vec3 ray = vec3((vUv * 2.0 - 1.0) * view, -1.0);

      // By day the room keeps its own light. Towards night it dims and cools.
      vec3 light = mix(vec3(0.55, 0.72, 1.0), vec3(1.0), ambient) * ambient;
      for (int i = 0; i < ${MAX_BULBS}; i++) {
        if (i >= bulbs) break;
        // Where this pixel is on the light's own wall, and so how far it is from the bulb.
        float far = wall[i].w / min(dot(wall[i].xyz, ray), -0.05);
        float got = falls(i, wall[i].xyz, ray * far);
        if (back[i].w != 0.0) {
          // Whichever the eye meets first: the ceiling, or the wall behind.
          float then = back[i].w / min(dot(back[i].xyz, ray), -0.05);
          got = mix(got, falls(i, back[i].xyz, ray * then), smoothstep(-0.22, 0.22, (far - then) / (far + then)));
        }
        light += bulbColour[i].rgb * bulb[i].w * got;
      }
      gl_FragColor = vec4(toScreen(surface * light), 1.0);
    }
  `,
}

/** Bulb colour for a colour temperature, scaled so the strongest channel is 1. */
function bulbTint(kelvin) {
  const t = MathUtils.clamp((kelvin - 2200) / (6500 - 2200), 0, 1)
  const warm = new Color().setRGB(1, 0.66, 0.34)
  const plain = new Color().setRGB(1, 0.92, 0.82)
  const cool = new Color().setRGB(0.86, 0.93, 1)
  return t < 0.5 ? warm.lerp(plain, t * 2) : plain.lerp(cool, t * 2 - 1)
}

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const rad = MathUtils.degToRad
const turned = (yaw, pitch) => new Quaternion().setFromAxisAngle(X, rad(pitch)).multiply(new Quaternion().setFromAxisAngle(Y, rad(yaw)))
const STILL = Math.tan(rad(FOV / 2))
/** A light's own right, up and out, given with y down and z forward, as a turn of its model. */
const standing = (right, up, out) => {
  const v = ([x, y, z]) => new Vector3(x, -y, -z)
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(v(right), v(up), v(out)))
}
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export class Engine {
  /** @param {HTMLCanvasElement} canvas @param {(state: object) => void} onChange lights were added, changed or picked
   *  @param {(box: number[] | null, way: number | null) => void} onDraw each frame, with the picked light's outline,
   *  or if it's out of the picture, which way it is @param {(state: string) => void} onFollow how well the live camera holds on */
  constructor(canvas, onChange, onDraw, onFollow = () => {}) {
    this.canvas = canvas
    this.onChange = onChange
    this.onDraw = onDraw
    this.onFollow = onFollow
    this.renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.autoClear = false
    this.renderer.setClearColor(PICTURE)
    this.mirror = new PMREMGenerator(this.renderer)
    this.wall = new ShaderMaterial({
      ...wallShader,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        room: { value: null }, cover: { value: new Vector2(1, 1) }, view: { value: new Vector2(1, 1) },
        ambient: { value: 1 }, bulbs: { value: 0 },
        bulb: { value: Array.from({ length: MAX_BULBS }, () => new Vector4()) },
        bulbColour: { value: Array.from({ length: MAX_BULBS }, () => new Vector4()) },
        wall: { value: Array.from({ length: MAX_BULBS }, () => new Vector4(0, 0, 1, 1)) },
        back: { value: Array.from({ length: MAX_BULBS }, () => new Vector4()) },
        up: { value: Array.from({ length: MAX_BULBS }, () => new Vector3(0, 1, 0)) },
      },
    })
    this.backdrop = new Scene()
    this.backdrop.add(new Mesh(new PlaneGeometry(2, 2), this.wall))
    // Two views share the canvas: the room, and one light by itself in front of a plain wall.
    const view = (fov) => ({ scene: new Scene(), camera: new PerspectiveCamera(fov, 1, 0.05, 50), picture: null, shape: null, cover: [1, 1], reflected: null })
    this.room = view(FOV)
    this.solo = { ...view(SOLO_FOV), lamp: null, yaw: 0, pitch: 0, zoom: 1 }
    this.showing = this.room
    this.lamps = []
    this.assets = new Map()
    this.ambient = 0.45
    this.kelvin = 2700
    this.power = 1
    this.wallTurn = 0 // the angle of the wall in the picture
    this.picked = null
    this.source = null
    this.live = null // the camera, while it's on
    this.tan = STILL // half of the picture's longer side, a metre away
    this.edges = [] // straight edges in a still picture
    this.up = null // which way is up in it, if that's known
    this.straight = false // one of our own photos, taken level
    this.nextId = 1
    this.calls = 0
    this.frame = this.frame.bind(this)
    this.paint(this.solo, plainWall())
    this.resizer = new ResizeObserver(() => this.resize())
    this.resizer.observe(canvas.parentElement)
    this.resize()
  }

  dispose() {
    this.dead = true
    cancelAnimationFrame(this.request)
    this.resizer.disconnect()
    this.live?.dispose()
    for (const lamp of [...this.lamps, this.solo.lamp]) lamp?.dispose()
    this.lamps = []
    for (const asset of this.assets.values()) asset.then?.((a) => a.dispose(), () => {})
    this.assets.clear()
    for (const v of [this.room, this.solo]) { if (v.own) v.picture?.dispose(); v.reflected?.dispose() }
    this.mirror.dispose()
    this.wall.dispose()
    this.renderer.dispose()
  }

  // ---- the room ----

  /** Gives a view its picture, and its lights something to reflect. */
  paint(view, source) {
    if (view.own) view.picture?.dispose()
    const t = new CanvasTexture(source)
    t.colorSpace = NoColorSpace // the shader converts it
    t.minFilter = LinearFilter
    t.generateMipmaps = false
    view.picture = t
    view.own = true
    this.reflect(view, source)
  }

  reflect(view, source) {
    const picture = surroundings(source)
    view.reflected = this.mirror.fromEquirectangular(picture, view.reflected)
    view.scene.environment = view.reflected.texture
    picture.dispose()
    view.at = performance.now()
  }

  /** Shows a still picture of a room. @param {HTMLCanvasElement} source
   *  @param {{ turn?: number, straight?: boolean }} about the angle of its wall, if known, and whether it was taken level */
  setRoom(source, { turn = 0, straight = false } = {}) {
    this.closeCamera()
    this.wallTurn = turn
    this.tan = STILL
    this.up = null
    this.straight = straight
    this.edges = straight ? [] : this.straightEdges(source)
    this.show(source)
    // Lights carried over from another room stand straight in this one.
    for (const l of this.lamps) { Object.assign(l, { near: 1, grow: 1, shows: 1 }); l.group.position.z = -DISTANCE; this.level(l) }
  }

  show(source) {
    this.source = source
    this.room.shape = [source.width, source.height]
    this.paint(this.room, source)
    this.resize()
  }

  /** The straight edges in a still picture, to tell what's upright and level in it. */
  straightEdges(source) {
    const k = 320 / Math.max(source.width, source.height)
    const w = Math.round(source.width * k), h = Math.round(source.height * k)
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true })
    c.imageSmoothingQuality = 'high'
    c.drawImage(source, 0, 0, w, h)
    const { data } = c.getImageData(0, 0, w, h)
    const d = new Float32Array(w * h)
    for (let i = 0; i < d.length; i++) d[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11
    return planes(edges({ w, h, d }, 1.5), { focal: 160 / this.tan, cx: (w - 1) / 2, cy: (h - 1) / 2 })
  }

  // ---- the live camera ----

  /** Gets everything ready to follow the camera. Call it straight from a tap: iPhones insist on that for their motion sensor. */
  openCamera() {
    this.live ??= new Live(this.renderer, () => { if (this.showing === this.room) this.draw() })
    return this.live.sense()
  }

  /** @param {HTMLVideoElement} video already playing */
  follow(video) {
    this.wallTurn = 0
    this.straight = false
    this.edges = []
    this.up = null
    this.source = video
    this.room.shape = [video.videoWidth, video.videoHeight]
    this.reflect(this.room, video)
    this.live.start(video)
    this.resize()
    for (const l of this.lamps) { l.near = l.grow = 1; l.group.position.z = -DISTANCE; this.level(l); this.hang(l) }
  }

  closeCamera() {
    if (!this.live) return
    this.live.dispose()
    this.live = null
    this.room.picture = null
    this.said = this.mood = 'off'
    this.onFollow('off')
  }

  /** Keeps the current camera picture as a still, so it can be worked on without holding the phone up. */
  async freeze() {
    const { still, ...seen } = await this.live.still()
    if (this.dead || !this.live) return
    this.arrive(seen)
    const [held] = this.lamps.filter((l) => l.shows)
    // Which way is up: as the phone says, or as the light already hangs.
    this.up = seen.up ?? (held && new Vector3(0, 1, 0).applyQuaternion(held.base).multiply(new Vector3(1, -1, -1)).toArray())
    this.closeCamera()
    this.edges = this.straightEdges(still)
    this.show(still)
  }

  /** Puts every light where the tracker found it in the newest picture. */
  arrive({ picture, across, tan, up, lights, state, grip, dark }) {
    const { room } = this
    room.picture = picture
    room.own = false
    this.up = up
    if (across[0] / across[1] !== room.shape[0] / room.shape[1] || Math.abs(tan / this.tan - 1) > 2e-4) {
      room.shape = across
      this.tan = tan
      this.aim()
    }
    for (const lamp of this.lamps) {
      if (state === 'none') { lamp.shows = 1; continue } // nobody to say where, so it stays where it is on screen
      if (lamp.run !== this.live.run) this.hang(lamp)
      const seen = lights.get(lamp.id)
      if (!seen || seen.call !== lamp.call) continue // on its way there
      const [x, y, z] = seen.at
      lamp.group.position.set(x, -y, -z).multiplyScalar(lamp.near)
      lamp.base.copy(standing(...seen.stand))
      lamp.grow = seen.grow
      lamp.shows = seen.sure ? 1 : 0
      this.shape(lamp)
    }
    const hung = [...lights.values()]
    const lost = hung.length > 0 && !hung.some((l) => l.sure)
    // A bare wall gives nothing to hold on to, but a phone's sensor makes up for that.
    const loose = grip < 25 && !(up && hung.length)
    this.feel(state === 'none' ? 'off' : dark && grip < 40 ? 'dark' : lost ? 'lost' : loose || hung.some((l) => l.waiting) ? 'plain' : 'held')
  }

  /** Says how well the camera holds on, once that has lasted a moment. */
  feel(mood) {
    const now = performance.now()
    if (mood !== this.mood) { this.mood = mood; this.moodAt = now }
    if (mood === this.said || now - this.moodAt < (mood === 'held' ? 250 : 700)) return
    this.said = mood
    this.onFollow(mood)
  }

  /** Fixes a light to the room, at the place it has on screen now. */
  hang(lamp) {
    lamp.call = ++this.calls
    if (!this.live?.video) return
    lamp.run = this.live.run
    lamp.near = -lamp.group.position.z / DISTANCE
    const [x, y] = this.where(lamp)
    const { cover } = this.room
    this.live.hang(lamp.id, lamp.call, (x - 0.5) * cover[0] + 0.5, (y - 0.5) * cover[1] + 0.5, lamp.spec.hang)
  }

  resize() {
    if (this.dead) return
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement
    if (!w || !h) return
    const sharp = Math.min(window.devicePixelRatio || 1, 2)
    // A light drawn finer than the camera's own picture would look stuck on.
    const [pw, ph] = this.live && this.source ? [this.source.videoWidth, this.source.videoHeight] : [Infinity, Infinity]
    this.renderer.setPixelRatio(Math.min(sharp, Math.max(0.75, 1.15 * Math.min(pw / w, ph / h))))
    this.renderer.setSize(w, h, false)
    this.aim()
    this.draw()
  }

  /** Makes both cameras fit the screen, and the room's see what the picture shows. */
  aim() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement
    const screen = w / h
    const [sw, sh] = this.room.shape ?? [w, h]
    const picture = sw / sh
    this.room.cover = screen > picture ? [1, picture / screen] : [screen / picture, 1]
    // Cropping the picture to the screen narrows what is seen.
    const up = (picture > 1 ? this.tan / picture : this.tan) * this.room.cover[1]
    this.room.camera.fov = MathUtils.radToDeg(Math.atan(up) * 2)
    this.solo.camera.fov = SOLO_FOV
    for (const { camera } of [this.room, this.solo]) { camera.aspect = screen; camera.updateProjectionMatrix() }
  }

  set(settings) {
    Object.assign(this, settings)
    this.draw()
  }

  // ---- lights ----

  /** Fetches a light's model once, and forgets the ones not used for longest. */
  async load(spec) {
    let asset = this.assets.get(spec.key)
    this.assets.delete(spec.key)
    asset ??= loadLamp(spec, this.renderer, () => !this.dead).catch((error) => { this.assets.delete(spec.key); throw error })
    this.assets.set(spec.key, asset) // last in line again
    const done = await asset
    if (this.dead) done.dispose()
    const used = new Set([...this.lamps, this.solo.lamp].map((l) => l?.spec.key))
    for (const [key, old] of [...this.assets].slice(0, -KEEP)) {
      if (used.has(key)) continue
      this.assets.delete(key)
      old.then((a) => a.dispose(), () => {})
    }
    return done
  }

  /** Puts a light at a point on screen, given as fractions from the top left. */
  async add(spec, x, y, { size = spec.start, yaw = 0, pitch = 0 } = {}) {
    const asset = await this.load(spec)
    if (this.dead || this.lamps.length >= MAX_LAMPS) return null
    const lamp = new Lamp(asset, spec)
    // near: how close it was when it was put there. grow: makes up for a better idea of the camera's
    // angle. shows: 1 while its place is known, and fade follows that gently.
    Object.assign(lamp, { id: this.nextId++, size, yaw, pitch, base: new Quaternion(), shown: { yaw, pitch }, near: 1, grow: 1, shows: this.live ? 0 : 1, fade: 0 })
    this.room.scene.add(lamp.group)
    this.lamps.push(lamp)
    lamp.group.position.z = -DISTANCE
    this.put(lamp, x, y)
    this.level(lamp)
    this.hang(lamp)
    this.pick(lamp.id)
    return lamp.id
  }

  /** Swaps a placed light for another, keeping its place. */
  async swap(id, spec) {
    const asset = await this.load(spec)
    const old = this.find(id)
    if (this.dead || !old) return
    const lamp = new Lamp(asset, spec)
    const { size, yaw, pitch, base, shown, near, grow, shows, fade, call, run } = old
    Object.assign(lamp, { id, size, yaw, pitch, base, shown, near, grow, shows, fade, call, run })
    lamp.group.position.copy(old.group.position)
    this.room.scene.add(lamp.group)
    this.lamps[this.lamps.indexOf(old)] = lamp
    old.dispose()
    if (old.spec.hang !== spec.hang) {
      Object.assign(lamp, { size: spec.start, yaw: 0, pitch: 0, shown: { yaw: 0, pitch: 0 } })
      this.level(lamp)
      if (shows) this.hang(lamp)
    }
    this.shape(lamp)
    this.pick(id)
  }

  find(id) { return this.lamps.find((l) => l.id === id) }

  shape(lamp) {
    lamp.group.scale.setScalar(lamp.size * lamp.grow)
    lamp.group.quaternion.copy(lamp.base).multiply(turned(lamp.shown.yaw + (lamp.spec.hang === 'wall' ? this.wallTurn : 0), lamp.shown.pitch))
  }

  /** Stands a light upright on the wall or ceiling at its place, as far as the picture tells. */
  level(lamp) {
    const { x, y, z } = lamp.group.position
    if (this.straight) {
      // Near the edge you'd see it from the side, but "Straight" should look straight, so it's only turned part of the way.
      lamp.base.setFromAxisAngle(Y, Math.atan2(-x, -z) * 0.65)
    } else {
      const ray = [x, -y, -z], { hang } = lamp.spec
      const { up, wall } = this.up ? { up: this.up, wall: hang === 'wall' ? wallAt(this.edges, this.up, ray) : null } : upright(this.edges, ray, hang)
      const s = stand(up, wall, [ray[0] * 0.65, ray[1], ray[2]])
      lamp.base.copy(standing(...[0, 1, 2].map((k) => [s[k], s[3 + k], s[6 + k]])))
    }
    this.shape(lamp)
  }

  /** Moves a light to a point on screen, as far away as it was. */
  put(lamp, x, y) {
    const { camera } = this.room
    const up = Math.tan(rad(camera.fov / 2))
    const away = Math.max(0.3, -lamp.group.position.z)
    lamp.group.position.set((x * 2 - 1) * up * camera.aspect, (1 - y * 2) * up, -1).multiplyScalar(away)
    this.draw()
  }

  /** Where a light's mounting point is on screen, as fractions from the top left. */
  where(lamp) {
    const p = lamp.group.position.clone().project(this.camera())
    return [(p.x + 1) / 2, (1 - p.y) / 2]
  }

  camera() { this.room.camera.updateMatrixWorld(); return this.room.camera }

  /** Moves a light. While it's `held` by a finger it stays on the screen; when let go it stays in the room. */
  move(id, x, y, held = false) {
    const lamp = this.find(id)
    if (!lamp) return
    if (!lamp.shows) { lamp.group.position.z = -DISTANCE; lamp.shows = 1 } // brought back to where you're looking
    this.put(lamp, MathUtils.clamp(x, 0.01, 0.99), MathUtils.clamp(y, 0.01, 0.99))
    if (held) lamp.call = ++this.calls // answers from before don't count any more
    else this.letGo(id)
  }

  letGo(id) {
    const lamp = this.find(id)
    if (!lamp) return
    if (this.live) this.hang(lamp)
    else this.level(lamp)
    this.draw()
  }

  change(id, { size, yaw, pitch }) {
    const lamp = this.find(id)
    if (!lamp) return
    if (size != null) lamp.size = MathUtils.clamp(size, 0.25, 4)
    if (yaw != null) lamp.yaw = yaw
    if (pitch != null) lamp.pitch = pitch
    this.shape(lamp)
    this.tell()
    this.draw()
  }

  pick(id) {
    this.picked = id
    this.tell()
    this.draw()
  }

  remove(id) {
    const lamp = this.find(id)
    if (!lamp) return
    lamp.dispose()
    this.live?.drop(id)
    this.lamps = this.lamps.filter((l) => l !== lamp)
    if (this.picked === id) this.picked = this.lamps.at(-1)?.id ?? null
    this.tell()
    this.draw()
  }

  tell() {
    this.onChange({
      picked: this.picked,
      lamps: this.lamps.map(({ id, spec, size, yaw, pitch }) => ({ id, key: spec.key, size, yaw, pitch })),
    })
  }

  /** A light's outline on screen, as fractions: left, top, right, bottom. Null when it isn't in the picture. */
  box(lamp) {
    if (!lamp.shows || lamp.group.position.z > -0.15) return null
    lamp.group.updateMatrixWorld()
    const cam = this.camera()
    let l = 1e9, t = 1e9, r = -1e9, b = -1e9
    const p = new Vector3()
    for (const point of lamp.asset.points) {
      p.copy(point).applyMatrix4(lamp.root.matrixWorld).project(cam)
      l = Math.min(l, (p.x + 1) / 2); r = Math.max(r, (p.x + 1) / 2)
      t = Math.min(t, (1 - p.y) / 2); b = Math.max(b, (1 - p.y) / 2)
    }
    return r > 0 && l < 1 && b > 0 && t < 1 ? [l, t, r, b] : null
  }

  /** Which way to turn the camera to find a light that's out of the picture, as an angle on screen: 0 is
   *  right, 90 is down. Null if it's in the picture, or its place isn't known. */
  way(lamp) {
    if (!this.live || !lamp.shows || this.box(lamp)) return null
    const { x, y } = lamp.group.position
    return MathUtils.radToDeg(Math.atan2(-y, x))
  }

  /** The light under a point on screen, the chosen one first. */
  at(x, y) {
    const pad = 12 / this.canvas.clientWidth
    const inside = (lamp) => {
      const box = this.box(lamp)
      return box && x > box[0] - pad && x < box[2] + pad && y > box[1] - pad && y < box[3] + pad
    }
    return [...this.lamps].sort((a, b) => (b.id === this.picked) - (a.id === this.picked)).find(inside)?.id ?? null
  }

  // ---- one light by itself ----

  /** Gets a light ready to be looked at by itself. */
  async stand(spec) {
    this.wanted = spec.key
    const asset = await this.load(spec)
    if (this.dead || this.wanted !== spec.key || this.solo.lamp?.spec.key === spec.key) return
    const { scene, lamp: old } = this.solo
    const lamp = new Lamp(asset, spec)
    const { middle, radius } = lamp.size()
    lamp.root.position.copy(middle).negate()
    Object.assign(lamp, { radius, shown: old?.spec.hang === spec.hang ? old.shown : { yaw: this.solo.yaw, pitch: this.solo.pitch } })
    old?.dispose()
    this.solo.lamp = lamp
    scene.add(lamp.group)
    this.draw()
  }

  /** Shows the light by itself, or the room again. */
  alone(on) {
    this.showing = on ? this.solo : this.room
    this.draw()
  }

  /** Turns the light that stands by itself: to an angle, or by a drag straight away. */
  turn({ yaw, pitch, zoom }, now = false) {
    const s = this.solo
    if (yaw != null) s.yaw = now ? yaw : s.yaw + MathUtils.euclideanModulo(yaw - s.yaw + 180, 360) - 180
    if (pitch != null) s.pitch = MathUtils.clamp(pitch, -70, 70)
    if (zoom != null) s.zoom = MathUtils.clamp(zoom, 0.6, 2.6)
    if (now && s.lamp) s.lamp.shown = { yaw: s.yaw, pitch: s.pitch }
    this.draw()
  }

  /** Little pictures of the light from each angle, for the buttons. */
  pictures(angles, size) {
    const { lamp, scene, camera } = this.solo
    if (!lamp || this.dead) return []
    const { shown } = lamp
    const { fov, aspect } = camera
    const px = Math.round(size * this.renderer.getPixelRatio())
    camera.aspect = 1
    camera.updateProjectionMatrix()
    const out = angles.map(({ yaw, pitch }) => {
      this.pose(lamp, yaw, pitch, 1)
      camera.updateMatrixWorld()
      lamp.light(camera, { ambient: 0.85, power: 0.8, tint: bulbTint(2700) })
      lamp.halos.forEach((h) => { h.visible = false })
      sortGlass([lamp])
      this.renderer.setViewport(0, 0, size, size)
      this.renderer.clear()
      this.renderer.render(scene, camera)
      const c = Object.assign(document.createElement('canvas'), { width: px, height: px })
      c.getContext('2d').drawImage(this.canvas, 0, this.canvas.height - px, px, px, 0, 0, px, px)
      return c.toDataURL('image/webp', 0.9)
    })
    lamp.halos.forEach((h) => { h.visible = true })
    lamp.shown = shown
    camera.aspect = aspect
    camera.fov = fov
    camera.updateProjectionMatrix()
    this.renderer.setViewport(0, 0, this.canvas.clientWidth, this.canvas.clientHeight)
    this.render() // before the browser can show what was just drawn
    return out
  }

  pose(lamp, yaw, pitch, zoom) {
    const { camera } = this.solo
    const half = Math.atan(Math.tan(rad(SOLO_FOV / 2)) * Math.min(1, camera.aspect))
    lamp.group.position.set(0, 0, -lamp.radius / Math.sin(half) / zoom)
    lamp.group.quaternion.copy(turned(yaw, pitch))
  }

  // ---- drawing ----

  /** Asks for one new frame. Nothing is drawn while nothing changes, which saves the phone's battery. */
  draw() {
    if (!this.request && !this.dead) this.request = requestAnimationFrame(this.frame)
  }

  frame(now) {
    this.request = 0
    if (this.dead) return
    // Lights turn smoothly to a new angle.
    const share = still() ? 1 : 1 - Math.exp(-Math.min(now - (this.last ?? now) || 16, 50) / 70)
    this.last = now
    let turning = false
    const inRoom = this.showing === this.room
    const seen = inRoom && this.live?.take()
    if (seen) this.arrive(seen)
    for (const lamp of inRoom ? this.lamps : [this.solo.lamp]) {
      if (!lamp) continue
      const goal = inRoom ? lamp : this.solo
      const { shown } = lamp
      for (const k of ['yaw', 'pitch']) {
        const gap = goal[k] - shown[k]
        if (!gap) continue
        shown[k] = Math.abs(gap) < 0.1 ? goal[k] : shown[k] + gap * share
        turning = true
      }
      if (!inRoom) continue
      if (lamp.fade !== lamp.shows) {
        const step = still() ? 1 : Math.min(now - (this.before ?? now) || 16, 50) / APPEAR
        lamp.fade = lamp.shows > lamp.fade ? Math.min(1, lamp.fade + step) : Math.max(0, lamp.fade - step)
        turning = true
      }
      this.shape(lamp)
    }
    if (this.live?.video && inRoom && now - this.room.at > 4000) this.reflect(this.room, this.source)
    this.render()
    const lamp = this.find(this.picked)
    this.onDraw(lamp ? this.box(lamp) : null, lamp ? this.way(lamp) : null)
    if (turning) this.draw()
    else this.last = undefined
    this.before = turning ? now : undefined
  }

  render() {
    const { showing: view } = this
    const { camera, scene } = view
    const { ambient, power } = this
    const lamps = view === this.solo ? [view.lamp].filter(Boolean) : this.lamps
    if (view === this.solo && view.lamp) this.pose(view.lamp, view.lamp.shown.yaw, view.lamp.shown.pitch, view.zoom)
    camera.updateMatrixWorld()
    const tint = bulbTint(this.kelvin)
    const u = this.wall.uniforms
    // Eyes adjust: the same light looks far brighter in a dark room than at noon.
    const reach = power * MathUtils.lerp(1.5, 0.75, ambient)
    let n = 0
    for (const lamp of lamps) {
      const fade = view === this.solo ? 1 : lamp.fade
      lamp.group.visible = fade > 0
      if (!fade) continue
      const { normal, up, wall, back, facing, bulbs, colour, share, scale } = lamp.light(camera, { ambient, power, tint, fade })
      // Seen from behind, the wall isn't there to be lit.
      const seen = fade * MathUtils.smoothstep(-facing, 0, 0.22)
      for (const b of bulbs) {
        if (n >= MAX_BULBS) break
        // Light spreads in proportion to the lamp, so resizing a lamp resizes its pool of light.
        u.bulb.value[n].set(b.x, b.y, b.z, reach * share * scale * scale * 3.4 * seen)
        u.bulbColour.value[n].set(colour.x, colour.y, colour.z, lamp.spec.open ? 1 : 0)
        u.wall.value[n].set(normal.x, normal.y, normal.z, wall)
        u.back.value[n].copy(back)
        u.up.value[n].copy(up)
        n++
      }
    }
    sortGlass(lamps.filter((l) => l.group.visible))
    const half = Math.tan(rad(camera.fov / 2))
    u.view.value.set(half * camera.aspect, half)
    u.cover.value.set(...view.cover)
    u.room.value = view.picture
    u.bulbs.value = n
    u.ambient.value = ambient
    this.renderer.clear()
    if (view.picture) this.renderer.render(this.backdrop, camera)
    this.renderer.render(scene, camera)
  }

  /** The finished picture, as a JPEG. */
  async photo() {
    this.render()
    return new Promise((resolve) => this.canvas.toBlob(resolve, 'image/jpeg', 0.92))
  }
}
