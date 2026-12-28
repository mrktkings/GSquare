// Draws a room (live camera or photo) with lights in it, and lets them light the room. The same canvas
// also shows one light by itself, to turn all the way round.
//
// The room is a full-screen picture whose brightness is worked out per pixel from the "room light"
// setting plus whatever each light throws on the wall around it. The lights are solid 3D models
// (lamp.js), so they look right from any angle and when a phone looks around.
import {
  CanvasTexture, Color, Euler, LinearFilter, MathUtils, Mesh, NoColorSpace, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, Quaternion, Scene, ShaderMaterial, SRGBColorSpace, Vector2, Vector3, Vector4, VideoTexture, WebGLRenderer,
} from 'three'
import { COLOUR, Lamp, loadLamp, plainWall, sortGlass, surroundings } from './lamp.js'

const MAX_BULBS = 30
export const MAX_LAMPS = 6
const DISTANCE = 2.4 // how far away a newly placed light is taken to be, in metres
const FOV = 60 // of the picture's longer side; close to a phone's main camera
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
    uniform vec4 wall[${MAX_BULBS}];      // the wall behind that light: normal, and distance along it
    uniform vec3 up[${MAX_BULBS}];        // which way that light stands
    varying vec2 vUv;
    ${COLOUR}
    void main() {
      vec2 at = (vUv - 0.5) * cover + 0.5;
      vec3 surface = toLinear(texture2D(room, at).rgb);
      vec3 ray = vec3((vUv * 2.0 - 1.0) * view, -1.0);

      // By day the room keeps its own light. Towards night it dims and cools.
      vec3 light = mix(vec3(0.55, 0.72, 1.0), vec3(1.0), ambient) * ambient;
      for (int i = 0; i < ${MAX_BULBS}; i++) {
        if (i >= bulbs) break;
        // Where this pixel is on the light's wall, and so how far it is from the bulb.
        vec3 n = wall[i].xyz;
        float facing = dot(n, ray);
        vec3 spot = ray * (wall[i].w / min(facing, -0.05));
        vec3 gap = bulb[i].xyz - spot;
        float d2 = dot(gap, gap);
        float d = sqrt(d2);
        float lean = max(dot(gap, n), 0.0) / d;
        // An open glass throws more light up; the brass cup underneath holds some back.
        float high = dot(gap, up[i]) / -d;
        float throwUp = mix(1.0, 0.72 + 0.62 * smoothstep(-0.2, 0.95, high) - 0.42 * smoothstep(0.55, 0.98, -high), bulbColour[i].w);
        // A soft floor stops the light ending abruptly on other surfaces.
        light += bulbColour[i].rgb * bulb[i].w * (lean * throwUp * 0.035 / (d2 + 0.016) + 0.012 / (d2 + 0.5));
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
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export class Engine {
  /** @param {HTMLCanvasElement} canvas @param {(state: object) => void} onChange lights were added, changed or picked
   *  @param {(box: number[] | null) => void} onDraw each frame, with the picked light's outline */
  constructor(canvas, onChange, onDraw) {
    this.canvas = canvas
    this.onChange = onChange
    this.onDraw = onDraw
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
        up: { value: Array.from({ length: MAX_BULBS }, () => new Vector3(0, 1, 0)) },
      },
    })
    this.backdrop = new Scene()
    this.backdrop.add(new Mesh(new PlaneGeometry(2, 2), this.wall))
    // Two views share the canvas: the room, and one light by itself in front of a plain wall.
    const view = (fov) => ({ scene: new Scene(), camera: new PerspectiveCamera(fov, 1, 0.05, 50), picture: null, cover: [1, 1], reflected: null })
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
    this.moving = false // true while the picture itself changes every frame
    this.sensor = null
    this.heading = new Quaternion()
    this.nextId = 1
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
    this.stopSensor()
    for (const lamp of [...this.lamps, this.solo.lamp]) lamp?.dispose()
    this.lamps = []
    for (const asset of this.assets.values()) asset.then?.((a) => a.dispose(), () => {})
    this.assets.clear()
    for (const v of [this.room, this.solo]) { v.picture?.dispose(); v.reflected?.dispose() }
    this.mirror.dispose()
    this.wall.dispose()
    this.renderer.dispose()
  }

  // ---- the room ----

  /** Gives a view its picture, and its lights something to reflect. */
  paint(view, source, live = false) {
    view.picture?.dispose()
    const t = live ? new VideoTexture(source) : new CanvasTexture(source)
    t.colorSpace = NoColorSpace // the shader converts it
    t.minFilter = LinearFilter
    t.generateMipmaps = false
    view.picture = t
    this.reflect(view, source)
  }

  reflect(view, source) {
    const picture = surroundings(source)
    view.reflected = this.mirror.fromEquirectangular(picture, view.reflected)
    view.scene.environment = view.reflected.texture
    picture.dispose()
    view.at = performance.now()
  }

  /** @param {HTMLVideoElement | HTMLImageElement | HTMLCanvasElement} source @param {{ live?: boolean, turn?: number }} settings */
  setRoom(source, { live = false, turn = 0 } = {}) {
    this.wallTurn = turn
    // Lights carried over from another room stand straight in this one.
    for (const l of this.lamps) this.level(l)
    this.show(source, live)
  }

  show(source, live) {
    this.source = source
    this.moving = live
    this.paint(this.room, source, live)
    this.resize()
  }

  /** Keeps the current camera picture as a still, so it can be worked on without holding the phone up. */
  freeze() {
    const v = this.source
    const copy = document.createElement('canvas')
    copy.width = v.videoWidth
    copy.height = v.videoHeight
    copy.getContext('2d').drawImage(v, 0, 0)
    this.stopSensor()
    this.show(copy, false)
  }

  resize() {
    if (this.dead) return
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement
    if (!w || !h) return
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setSize(w, h, false)
    const s = this.source
    const sw = s?.videoWidth || s?.naturalWidth || s?.width || w
    const sh = s?.videoHeight || s?.naturalHeight || s?.height || h
    const screen = w / h
    const picture = sw / sh
    this.room.cover = screen > picture ? [1, picture / screen] : [screen / picture, 1]
    // The picture's longer side spans FOV; cropping it to the screen narrows that.
    const half = Math.tan(rad(FOV / 2))
    const up = (picture > 1 ? half / picture : half) * this.room.cover[1]
    this.room.camera.fov = MathUtils.radToDeg(Math.atan(up) * 2)
    this.solo.camera.fov = SOLO_FOV
    for (const { camera } of [this.room, this.solo]) { camera.aspect = screen; camera.updateProjectionMatrix() }
    this.draw()
  }

  set(settings) {
    Object.assign(this, settings)
    this.draw()
  }

  // ---- looking around with a phone ----

  /** Follows the phone's rotation so lights stay on the wall as you look around. Needs a tap on iPhones. */
  async startSensor() {
    const E = window.DeviceOrientationEvent
    if (!E || this.sensor) return false
    if (E.requestPermission) {
      try { if ((await E.requestPermission()) !== 'granted') return false } catch { return false }
    }
    const euler = new Euler()
    const flip = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)
    const turn = new Quaternion()
    const z = new Vector3(0, 0, 1)
    const goal = new Quaternion()
    this.sensor = (e) => {
      if (e.alpha == null) return
      const screen = rad(window.screen.orientation?.angle ?? window.orientation ?? 0)
      goal.setFromEuler(euler.set(rad(e.beta), rad(e.alpha), -rad(e.gamma), 'YXZ')).multiply(flip).multiply(turn.setFromAxisAngle(z, -screen))
      if (!this.tracking) {
        // First reading: carry over anything placed before it arrived.
        this.tracking = true
        for (const l of this.lamps) { l.group.position.applyQuaternion(goal); l.base.premultiply(goal); this.level(l) }
        this.heading.copy(goal)
      }
      this.heading.slerp(goal, 0.5) // takes the shake out
      this.room.camera.quaternion.copy(this.heading)
      this.draw()
    }
    window.addEventListener('deviceorientation', this.sensor)
    return true
  }

  stopSensor() {
    if (this.sensor) window.removeEventListener('deviceorientation', this.sensor)
    // Keep each light where it is on screen, now that the view no longer turns.
    const turn = this.heading.clone().invert()
    for (const l of this.lamps) { l.group.position.applyQuaternion(turn); l.base.premultiply(turn); this.shape(l) }
    this.sensor = null
    this.tracking = false
    this.heading.identity()
    this.room.camera.quaternion.identity()
  }

  // ---- lights ----

  /** Fetches a light's model once, and forgets the ones not used for longest. */
  async load(spec) {
    let asset = this.assets.get(spec.key)
    this.assets.delete(spec.key)
    asset ??= loadLamp(spec, this.renderer).catch((error) => { this.assets.delete(spec.key); throw error })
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
    Object.assign(lamp, { id: this.nextId++, size, yaw, pitch, base: new Quaternion(), shown: { yaw, pitch } })
    this.room.scene.add(lamp.group)
    this.lamps.push(lamp)
    this.put(lamp, x, y)
    this.pick(lamp.id)
    return lamp.id
  }

  /** Swaps a placed light for another, keeping its place. */
  async swap(id, spec) {
    const asset = await this.load(spec)
    const old = this.find(id)
    if (this.dead || !old) return
    const lamp = new Lamp(asset, spec)
    const { size, yaw, pitch, base, shown } = old
    Object.assign(lamp, { id, size, yaw, pitch, base, shown })
    if (old.spec.hang !== spec.hang) Object.assign(lamp, { size: spec.start, yaw: 0, pitch: 0, shown: { yaw: 0, pitch: 0 } })
    lamp.group.position.copy(old.group.position)
    this.room.scene.add(lamp.group)
    this.lamps[this.lamps.indexOf(old)] = lamp
    old.dispose()
    this.shape(lamp)
    this.pick(id)
  }

  find(id) { return this.lamps.find((l) => l.id === id) }

  shape(lamp) {
    lamp.group.scale.setScalar(lamp.size)
    lamp.group.quaternion.copy(lamp.base).multiply(turned(lamp.shown.yaw + (lamp.spec.hang === 'wall' ? this.wallTurn : 0), lamp.shown.pitch))
  }

  /** Stands a light upright on a wall that faces the camera's current direction. In a still picture it
   *  is only turned part of the way: near the edge you'd see it from the side, but "Straight" should
   *  look straight. */
  level(lamp) {
    const away = lamp.group.position
    lamp.base.setFromAxisAngle(Y, Math.atan2(-away.x, -away.z) * (this.tracking ? 1 : 0.65))
    this.shape(lamp)
  }

  put(lamp, x, y) {
    const { camera } = this.room
    const up = Math.tan(rad(camera.fov / 2))
    const ray = new Vector3((x * 2 - 1) * up * camera.aspect, (1 - y * 2) * up, -1)
    lamp.group.position.copy(ray).multiplyScalar(DISTANCE).applyQuaternion(camera.quaternion)
    this.level(lamp)
    this.draw()
  }

  /** Where a light's mounting point is on screen, as fractions from the top left. */
  where(lamp) {
    const p = lamp.group.position.clone().project(this.camera())
    return [(p.x + 1) / 2, (1 - p.y) / 2]
  }

  camera() { this.room.camera.updateMatrixWorld(); return this.room.camera }

  move(id, x, y) {
    const lamp = this.find(id)
    if (lamp) this.put(lamp, MathUtils.clamp(x, 0.01, 0.99), MathUtils.clamp(y, 0.01, 0.99))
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

  /** A light's outline on screen, as fractions: left, top, right, bottom. */
  box(lamp) {
    lamp.group.updateMatrixWorld()
    const cam = this.camera()
    let l = 1e9, t = 1e9, r = -1e9, b = -1e9
    const p = new Vector3()
    for (const point of lamp.asset.points) {
      p.copy(point).applyMatrix4(lamp.root.matrixWorld).project(cam)
      l = Math.min(l, (p.x + 1) / 2); r = Math.max(r, (p.x + 1) / 2)
      t = Math.min(t, (1 - p.y) / 2); b = Math.max(b, (1 - p.y) / 2)
    }
    return [l, t, r, b]
  }

  /** The light under a point on screen, the chosen one first. */
  at(x, y) {
    const pad = 12 / this.canvas.clientWidth
    const inside = (lamp) => {
      const [l, t, r, b] = this.box(lamp)
      return x > l - pad && x < r + pad && y > t - pad && y < b + pad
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
    for (const lamp of this.showing === this.solo ? [this.solo.lamp] : this.lamps) {
      if (!lamp) continue
      const goal = lamp === this.solo.lamp ? this.solo : lamp
      const { shown } = lamp
      for (const k of ['yaw', 'pitch']) {
        const gap = goal[k] - shown[k]
        if (!gap) continue
        shown[k] = Math.abs(gap) < 0.1 ? goal[k] : shown[k] + gap * share
        turning = true
      }
      if (lamp !== this.solo.lamp) this.shape(lamp)
    }
    if (this.moving && this.showing === this.room && now - this.room.at > 4000) this.reflect(this.room, this.source)
    this.render()
    const lamp = this.find(this.picked)
    this.onDraw(lamp ? this.box(lamp) : null)
    if (turning || (this.moving && this.showing === this.room)) this.draw()
    else this.last = undefined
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
      const { normal, up, wall, facing, bulbs, colour, share, scale } = lamp.light(camera, { ambient, power, tint })
      // Seen from behind, the wall isn't there to be lit.
      const seen = lamp.spec.hang === 'ceiling' ? 1 : MathUtils.smoothstep(-facing, 0, 0.22)
      for (const b of bulbs) {
        if (n >= MAX_BULBS) break
        // Light spreads in proportion to the lamp, so resizing a lamp resizes its pool of light.
        u.bulb.value[n].set(b.x, b.y, b.z, reach * share * scale * scale * 3.4 * seen)
        u.bulbColour.value[n].set(colour.x, colour.y, colour.z, lamp.spec.open ? 1 : 0)
        u.wall.value[n].set(normal.x, normal.y, normal.z, wall)
        u.up.value[n].copy(up)
        n++
      }
    }
    sortGlass(lamps)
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
