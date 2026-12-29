// The live camera. Every picture goes to the tracker first (track-worker.js) and is only shown once the
// answer is back, a few milliseconds later. So the lights never lag behind the room.
import { LinearFilter, MathUtils, Matrix4, NoColorSpace, Quaternion, Euler, Texture, Vector3 } from 'three'

const SIDE = 320 // longer side of the small pictures the tracker works with
const WIDE = 62 // degrees the camera is first taken to see across its longer side; the tracker finds out
const PATIENCE = 60 // pictures to wait for an answer: about two seconds, not counting time the page was asleep

const rad = MathUtils.degToRad
const screenAngle = () => window.screen.orientation?.angle ?? window.orientation ?? 0

const euler = new Euler()
const upright = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2) // a phone lying flat, to one held up
const forward = new Vector3(0, 0, 1)

/** Which way a phone's camera faces, as a rotation from the world (y up) to the camera (x right, y down, z forward). */
function facing({ alpha, beta, gamma }, angle) {
  const q = new Quaternion().setFromEuler(euler.set(rad(beta), rad(alpha), -rad(gamma), 'YXZ'))
    .multiply(upright).multiply(new Quaternion().setFromAxisAngle(forward, -rad(angle)))
  const e = new Matrix4().makeRotationFromQuaternion(q).elements // camera to world, column by column
  return [e[0], e[1], e[2], -e[4], -e[5], -e[6], -e[8], -e[9], -e[10]]
}

export class Live {
  /** @param {import('three').WebGLRenderer} renderer @param {() => void} ready there is a new picture to take() */
  constructor(renderer, ready) {
    this.renderer = renderer
    this.ready = ready
    this.turns = [] // what the motion sensor said since the last picture
    this.small = document.createElement('canvas')
    this.pen = this.small.getContext('2d', { willReadFrequently: true })
    // One picture on screen, one with its answer, and one on its way.
    this.slots = [0, 1, 2].map(() => {
      const t = new Texture()
      Object.assign(t, { colorSpace: NoColorSpace, minFilter: LinearFilter, generateMipmaps: false, isVideoTexture: true, update() {} })
      return t
    })
    this.id = 0
    this.run = 0 // counts trackers: a light has to be hung again when a new one takes over
    this.hire()
  }

  hire() {
    this.run++
    this.awake = false
    try {
      this.worker = new Worker(new URL('./track-worker.js', import.meta.url), { type: 'module' })
      this.worker.onmessage = ({ data }) => { if (data.awake) this.awake = true; else this.answer(data) }
      this.worker.onerror = () => this.giveUp()
    } catch { this.worker = null }
  }

  /** Listens to the phone's motion sensor. Call it straight from a tap, because iPhones insist on that. */
  async sense() {
    const E = window.DeviceOrientationEvent
    if (!E || this.sensor || !matchMedia('(pointer: coarse)').matches) return
    if (E.requestPermission) {
      try { if ((await E.requestPermission()) !== 'granted') return } catch { return }
    }
    if (this.dead) return
    this.sensor = (e) => {
      if (e.alpha == null || !this.video) return
      this.turns.push({ time: e.timeStamp, R: facing(e, this.angle) })
      if (this.turns.length > 60) this.turns.shift()
    }
    window.addEventListener('deviceorientation', this.sensor)
  }

  /** @param {HTMLVideoElement} video already playing */
  start(video) {
    this.video = video
    // The sensor is about the camera on the back.
    if (video.srcObject?.getVideoTracks?.()[0]?.getSettings?.().facingMode === 'user') this.deaf()
    this.begin()
    this.next()
  }

  begin() {
    const { videoWidth, videoHeight } = this.video
    const k = SIDE / Math.max(videoWidth, videoHeight)
    this.angle = screenAngle()
    this.w = this.small.width = Math.round(videoWidth * k)
    this.h = this.small.height = Math.round(videoHeight * k)
    this.focal = SIDE / 2 / Math.tan(rad(WIDE / 2))
    this.turns = []
    this.worker?.postMessage({ type: 'start', width: this.w, height: this.h, focal: this.focal })
  }

  next() {
    const { video } = this
    if (video.requestVideoFrameCallback) this.asked = video.requestVideoFrameCallback((now, about) => this.tick(now, about))
    else this.asked = requestAnimationFrame((now) => this.tick(now))
  }

  tick(now, about) {
    if (this.dead) return
    this.next()
    const { video } = this
    if (this.busy && ++this.missed > PATIENCE) this.giveUp()
    if (this.busy || video.readyState < 2 || !video.videoWidth) return
    if (!about && video.currentTime === this.time) return
    this.time = video.currentTime

    // A phone that is turned on its side turns its picture. The tracker keeps seeing it the old way up.
    this.roll = MathUtils.euclideanModulo(screenAngle() - this.angle, 360)
    const across = this.roll % 180 ? [this.h, this.w] : [this.w, this.h]
    if (Math.abs(Math.log((video.videoWidth / video.videoHeight) / (across[0] / across[1]))) > 0.03) {
      if (this.odd = (this.odd ?? 0) + 1, this.odd < 5) return // still turning
      this.begin()
      this.roll = 0
      across.splice(0, 2, this.w, this.h)
    }
    this.odd = 0

    // The same picture twice: one for the screen, and a small one for the tracker.
    const slot = this.slots.find((s) => s !== this.shown && s !== this.due)
    slot.image = video
    slot.needsUpdate = true
    this.renderer.initTexture(slot)
    const { pen, w, h } = this
    pen.setTransform(1, 0, 0, 1, w / 2, h / 2)
    pen.rotate(rad(this.roll))
    pen.imageSmoothingQuality = 'medium'
    pen.drawImage(video, -across[0] / 2, -across[1] / 2, ...across)
    let still = null
    if (this.keep) {
      still = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight })
      still.getContext('2d').drawImage(video, 0, 0)
    }
    Object.assign(slot.userData, { id: ++this.id, roll: this.roll, across, still })
    this.waiting = slot
    this.missed = 0
    if (!this.awake) return this.answer({ id: this.id, state: 'none', focal: this.focal, grip: 0, lights: [] })
    this.busy = true
    const { buffer } = pen.getImageData(0, 0, w, h).data
    this.worker.postMessage({ type: 'picture', id: this.id, time: about?.captureTime ?? now, pixels: buffer, turns: this.turns }, [buffer])
    this.turns = []
  }

  answer(seen) {
    if (this.dead) return
    this.busy = false
    if (seen.id !== this.waiting?.userData.id) return
    this.due = this.waiting
    this.due.userData.seen = seen
    const { still } = this.due.userData
    if (still) { this.keep({ ...this.take(), still }); this.keep = null } else this.ready()
  }

  /** The tracker has stopped. It gets a second chance; after that the picture goes on without it. */
  giveUp() {
    this.worker?.terminate()
    this.worker = null
    this.awake = this.busy = false
    if (this.run > 1 || this.dead) return
    this.hire()
    if (this.video) this.begin()
  }

  /** The newest picture and where everything was in it, or null if there isn't a new one. */
  take() {
    if (!this.due) return null
    const picture = this.shown = this.due
    this.due = null
    const { id, roll, across, seen } = picture.userData
    this.focal = seen.focal
    // From the way up the tracker sees it to the way up it is on screen now.
    const c = Math.round(Math.cos(rad(roll))), s = Math.round(Math.sin(rad(roll)))
    const turn = ([x, y, z]) => [x * c + y * s, y * c - x * s, z]
    const lights = new Map(seen.lights.map((l) => [l.light, {
      ...l,
      at: turn(l.at),
      stand: [[0, 3, 6], [1, 4, 7], [2, 5, 8]].map((k) => turn(k.map((i) => l.stand[i]))), // its own right, up and out
    }]))
    return { ...seen, id, picture, across, lights, up: seen.up && turn(seen.up), tan: SIDE / 2 / seen.focal }
  }

  /** Fixes a light to the room at a point in the picture on screen, given as fractions from its top left. */
  hang(light, call, x, y, kind) {
    const { id = 0, roll = 0, across = [this.w, this.h] } = this.shown?.userData ?? {}
    const c = Math.round(Math.cos(rad(roll))), s = Math.round(Math.sin(rad(roll)))
    const X = (x - 0.5) * across[0], Y = (y - 0.5) * across[1]
    this.worker?.postMessage({ type: 'hang', light, call, id, x: this.w / 2 + X * c - Y * s - 0.5, y: this.h / 2 + X * s + Y * c - 0.5, kind })
  }

  drop(light) { this.worker?.postMessage({ type: 'drop', light }) }

  /** The next picture at full size, with everything in its place. */
  still() { return new Promise((ok) => { this.keep = ok }) }

  deaf() {
    if (this.sensor) window.removeEventListener('deviceorientation', this.sensor)
    this.sensor = null
    this.turns = []
  }

  dispose() {
    this.dead = true
    this.deaf()
    if (this.video?.cancelVideoFrameCallback) this.video.cancelVideoFrameCallback(this.asked)
    else cancelAnimationFrame(this.asked)
    this.worker?.terminate()
    for (const t of this.slots) t.dispose()
  }
}
