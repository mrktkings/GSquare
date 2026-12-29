// One light: its solid model, how its brass and glass catch the room, and how its own bulbs light it.
//
// The models come from scripts/models.py. Their materials are named brass, arm, plate, socket, glass,
// glass-inside, bulb and filament, and the glass says what kind it is and how see-through.
import {
  AdditiveBlending, CustomBlending, DataTexture, DataUtils, EquirectangularReflectionMapping,
  Group, HalfFloatType, LinearFilter, LinearSRGBColorSpace, MaxEquation, Mesh, OneFactor, OneMinusSrcAlphaFactor,
  OrthographicCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

const MOST_BULBS = 5 // on one lamp

// Shared by everything drawn. Pictures come in as sRGB; light only adds up correctly in linear.
export const COLOUR = /* glsl */ `
  vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
  // Leaves ordinary brightness alone and rolls off highlights, so a lit wall never clips to flat white.
  // Done on the brightest channel, or warm light would turn yellow and then green as it got brighter.
  vec3 toScreen(vec3 c) {
    float m = max(max(c.r, c.g), max(c.b, 1e-4));
    float over = max(m - 0.7, 0.0);
    c *= (min(m, 0.7) + 0.3 * (1.0 - exp(-over / 0.3))) / m;
    c = mix(c, vec3(max(max(c.r, c.g), c.b)), 0.45 * (1.0 - exp(-over / 2.2)));
    return pow(max(c, 0.0), vec3(1.0 / 2.2));
  }
`

const OWN_LIGHT = /* glsl */ `
  uniform vec3 day;          // the room's light
  uniform float power;       // 0 off, 1 full
  uniform vec3 tint;         // of the bulbs
  uniform int bulbs;
  uniform vec3 bulb[${MOST_BULBS}];    // seen from the camera
  uniform float reach;       // the glass's radius
  uniform float soft;        // how evenly the glass spreads its light
  uniform float warm;        // how much of the bulb's colour it takes on
  uniform float deep;        // how much richer its own colour gets when lit
  uniform float gain;        // how brightly it glows
  uniform float fade;        // 1, or less while it appears or goes
  // Thins out into fine dots, so that nothing inside shows through.
  float dots() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
`

// On its outline a surface can seem to face a little away, and would mirror the room at full strength:
// a white line around the light.
const FACE_US = /* glsl */ `
  float towards = dot(normal, normalize(vViewPosition));
  if (towards < 0.25) normal = normalize(normal + normalize(vViewPosition) * (0.25 - towards));
`

// Each replaces the last step of three's own material, where outgoingLight is what the room gives it.
const FINISH = {
  brass: /* glsl */ `
    vec3 eye = normalize(vViewPosition);
    vec3 own = vec3(0.0);
    for (int i = 0; i < ${MOST_BULBS}; i++) {
      if (i >= bulbs) break;
      vec3 gap = bulb[i] + vViewPosition;
      float d2 = dot(gap, gap);
      vec3 l = gap / sqrt(d2);
      // The whole glass glows, not just a point, so both the shading and the highlight are broad.
      float face = max((dot(normal, l) + 0.35) / 1.35, 0.0);
      float shine = pow(max(dot(normal, normalize(l + eye)), 0.0), 14.0);
      own += (face * 0.55 + shine * 1.5 * step(0.0, dot(normal, l) + 0.2)) * reach * reach / (d2 + reach * reach * 0.35);
    }
    outgoingLight = (outgoingLight - totalEmissiveRadiance) * day * 1.25 + diffuseColor.rgb * (own * tint * power * 1.7 + 0.012);
    gl_FragColor = vec4(toScreen(outgoingLight), 1.0);
  `,
  glass: /* glsl */ `
    vec3 eye = normalize(vViewPosition);
    vec3 middle = bulb[0];
    float near = 1e9;
    for (int i = 0; i < ${MOST_BULBS}; i++) {
      if (i >= bulbs) break;
      vec3 g = bulb[i] + vViewPosition;
      if (dot(g, g) < near) { near = dot(g, g); middle = bulb[i]; }
    }
    vec3 gap = (middle + vViewPosition) / reach;
    // Glass near the bulb is brighter, and the bulb shows through where you look straight at it.
    float close = 1.35 / (0.6 + dot(gap, gap));
    float past = length(cross(eye, middle)) / reach;
    float hot = exp(-past * past * 3.2);
    float glow = mix(hot * 0.42 + close * 0.2 + 0.05, close * 0.95 + hot * 0.4 + 0.18, soft);
    // Light that has come through coloured glass is a deeper colour than the glass itself.
    vec3 lit = pow(diffuseColor.rgb, vec3(deep)) * mix(vec3(1.0), tint, warm) * glow * power;
    vec3 body = totalDiffuse * day + lit * gain;
    vec3 shine = totalSpecular * day;
    float a = diffuseColor.a;
    #ifdef SEE_THROUGH
      // Cut and ribbed glass bends the room and the bulb into bright edges.
      vec3 bent = refract(-eye, normal, 0.7);
      float miss = length(cross(gap, bent));
      shine += tint * power * exp(-miss * miss * 16.0) * 0.6 * (0.18 + diffuseColor.rgb);
      shine += mix(tint, vec3(1.0, 0.9, 0.78), 0.7) * power * exp(-past * past * 22.0) * (1.0 - soft); // the bulb itself, nearly white
      vec3 beyond = inverseTransformDirection(bent, viewMatrix);
      shine += textureCubeUV(envMap, envMapRotation * beyond, 0.2).rgb * diffuseColor.rgb * day * 0.18;
      float edge = 1.0 - abs(dot(normalize(vNormal), eye));
      a = mix(a, 1.0, edge * edge * edge * 0.65);
      a = mix(a, 1.0, power * 0.4 * soft * close * (1.0 - a));
    #endif
    gl_FragColor = vec4(toScreen(body + shine) * a + min(shine * 0.8, 1.0) * (1.0 - a), a);
  `,
  glow: /* glsl */ `
    vec3 burning = mix(vec3(1.0), tint, 0.6) * power * GLOW;
    float a = diffuseColor.a;
    gl_FragColor = vec4(toScreen((outgoingLight - totalEmissiveRadiance) * day + burning) * mix(a, 1.0, power * GLOW * 0.2) , mix(a, 1.0, power * GLOW * 0.1));
  `,
}
const KIND = {
  brass: 'brass', arm: 'brass', plate: 'brass', socket: 'brass',
  glass: 'glass', 'glass-inside': 'glass', bulb: 'glow', filament: 'glow',
}
const SOFT = { opal: 1, etched: 0.85, mosaic: 0.72, pressed: 0.42, clear: 0.1 }
const DEEP = { mosaic: 1.12, pressed: 1.12, clear: 1.3 }
const GAIN = { pressed: 0.85 } // any brighter and amber washes out to peach
const WARM = { opal: 0.85, etched: 0.6, mosaic: 0.42, pressed: 0.12, clear: 0.7 }

const shadowShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D picture;
    uniform float strength;
    varying vec2 vUv;
    void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, texture2D(picture, vUv).r * strength); }
  `,
}

/** Where a chandelier's cup meets the ceiling: dark at its edge, and soon gone. */
const contactShader = {
  vertexShader: shadowShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform float edge;
    uniform float strength;
    varying vec2 vUv;
    void main() {
      float near = 1.0 - smoothstep(edge * 0.9, 1.0, length(vUv - 0.5) * 2.0);
      gl_FragColor = vec4(0.0, 0.0, 0.0, near * near * strength);
    }
  `,
}

const haloShader = {
  vertexShader: shadowShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform vec3 colour;
    uniform float strength;
    varying vec2 vUv;
    void main() {
      float r = length(vUv - 0.5) * 2.0;
      gl_FragColor = vec4(colour * pow(max(1.0 - r, 0.0), 2.4) * strength, 1.0);
    }
  `,
}

// ---- what the brass and glass reflect ----

const ramp = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
let small

/** The room's own picture wrapped all the way round: as it is in front, mirrored behind the camera.
 *  Photos cut off bright things like windows, so those are made brighter again, and there is always
 *  one soft light up behind the camera to give the metal some shape. */
export function surroundings(source) {
  const W = 128
  const H = 64
  small ??= Object.assign(document.createElement('canvas'), { width: W, height: H })
  const ctx = small.getContext('2d', { willReadFrequently: true })
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(source, 0, 0, W / 2, H)
  ctx.setTransform(-1, 0, 0, 1, W, 0)
  ctx.drawImage(source, 0, 0, W / 2, H)
  const { data } = ctx.getImageData(0, 0, W, H)
  const light = new Float32Array(W * H * 3)
  let mean = 0
  for (let i = 0; i < W * H; i++) {
    const [r, g, b] = [0, 1, 2].map((c) => (data[i * 4 + c] / 255) ** 2.2)
    const bright = 0.3 * r + 0.59 * g + 0.11 * b
    const k = 1 + 3 * ramp(0.62, 1, bright)
    light.set([r * k, g * k, b * k], i * 3)
    mean += bright
  }
  mean = Math.max(mean / (W * H), 0.02)
  const level = (0.5 * mean + 0.5 * 0.32) / mean
  const out = new Uint16Array(W * H * 4)
  for (let y = 0; y < H; y++) {
    const up = Math.sin((0.5 - (y + 0.5) / H) * Math.PI)
    const out0 = Math.sqrt(1 - up * up)
    for (let x = 0; x < W; x++) {
      const a = ((x + 0.5) / W - 0.5) * Math.PI * 2
      const dx = Math.cos(a) * out0
      const dz = Math.sin(a) * out0
      const lamp = 6 * Math.exp((-0.5 * dx + 0.56 * up + 0.66 * dz - 1) * 22) + 1.8 * Math.exp((0.78 * dx + 0.25 * up + 0.57 * dz - 1) * 16)
      const i = y * W + x
      const o = ((H - 1 - y) * W + x) * 4
      const shade = 0.72 + 0.3 * up // floors give back less light than ceilings
      for (let c = 0; c < 3; c++) out[o + c] = DataUtils.toHalfFloat(light[i * 3 + c] * level * shade + lamp * [1, 0.95, 0.88][c] * (0.35 + 0.65 * Math.min(1, mean / 0.3)))
      out[o + 3] = DataUtils.toHalfFloat(1)
    }
  }
  const t = new DataTexture(out, W, H)
  t.type = HalfFloatType
  t.colorSpace = LinearSRGBColorSpace
  t.mapping = EquirectangularReflectionMapping
  t.minFilter = t.magFilter = LinearFilter
  t.wrapS = RepeatWrapping
  t.needsUpdate = true
  return t
}

/** A plain, softly lit wall for looking at a light by itself. */
export function plainWall() {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(128, 100, 10, 128, 120, 210)
  g.addColorStop(0, '#ece6da')
  g.addColorStop(1, '#c3b9a8')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 256, 256)
  return c
}

// ---- loading ----

/** The shadow the light throws on its wall, with light coming from above: worked out once and blurred. */
function castShadow(renderer, scene, spec) {
  const PIXELS = 256
  const lean = new Vector2(0.10, -0.42) // how far a shadow falls for each metre a part stands out
  const [x0, y0] = spec.low
  const [x1, y1, z1] = spec.high
  const pad = 0.05
  const area = { l: x0 - pad, r: x1 + pad + lean.x * z1, b: y0 - pad + lean.y * z1 * 0.8, t: y1 + pad }
  const target = () => new WebGLRenderTarget(PIXELS, PIXELS, { depthBuffer: false })
  const [a, b] = [target(), target()]
  const camera = new OrthographicCamera(area.l, area.r, area.t, area.b, 0, 4)
  camera.position.z = 2
  const mine = []
  const paint = (dark) => {
    const m = new ShaderMaterial({
      uniforms: { dark: { value: dark }, lean: { value: lean } },
      vertexShader: 'uniform vec2 lean; varying float z; void main() { vec4 p = modelMatrix * vec4(position, 1.0); z = p.z; p.xy += p.z * lean; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: 'uniform float dark; varying float z; void main() { gl_FragColor = vec4(dark * (1.0 - 0.6 * smoothstep(0.02, 0.3, z))); }',
      side: 2, depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendEquation: MaxEquation, blendSrc: OneFactor, blendDst: OneFactor,
    })
    mine.push(m)
    return m
  }
  const solid = paint(1)
  const original = new Map()
  scene.traverse((o) => {
    if (!o.isMesh) return
    original.set(o, o.material)
    o.material = o.material.userData.see ? paint(0.6 * (1 - o.material.userData.see)) : solid
  })
  const world = new Scene()
  world.add(scene)
  const blur = new ShaderMaterial({
    uniforms: { from: { value: null }, by: { value: new Vector2() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D from; uniform vec2 by; varying vec2 vUv;
      void main() { float s = 0.0, w = 0.0; for (int i = -8; i <= 8; i++) { float k = exp(-float(i * i) / 26.0); s += texture2D(from, vUv + by * float(i)).r * k; w += k; } gl_FragColor = vec4(s / w); }`,
    depthTest: false, depthWrite: false,
  })
  const page = new Mesh(new PlaneGeometry(2, 2), blur)
  const pages = new Scene()
  pages.add(page)
  const clear = renderer.getClearAlpha()
  renderer.setClearAlpha(0)
  renderer.setRenderTarget(a)
  renderer.clear()
  renderer.render(world, camera)
  const step = 0.0028 // metres between samples
  for (const [from, to, x, y] of [[a, b, step / (area.r - area.l), 0], [b, a, 0, step / (area.t - area.b)]]) {
    blur.uniforms.from.value = from.texture
    blur.uniforms.by.value.set(x, y)
    renderer.setRenderTarget(to)
    renderer.clear()
    renderer.render(pages, camera)
  }
  renderer.setRenderTarget(null)
  renderer.setClearAlpha(clear)
  world.remove(scene)
  original.forEach((m, o) => { o.material = m })
  mine.forEach((m) => m.dispose())
  blur.dispose()
  page.geometry.dispose()
  b.dispose()
  return { ...area, target: a }
}

/** The outermost points in 26 directions: enough to know how much of the screen the light covers. */
function outermost(scene) {
  const points = []
  const v = new Vector3()
  const directions = []
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) directions.push(new Vector3(x, y, z).normalize())
  const best = directions.map(() => ({ far: -Infinity, at: new Vector3() }))
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    const p = o.geometry?.attributes.position
    if (!p) return
    for (let i = 0; i < p.count; i += 3) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld)
      directions.forEach((d, k) => { const far = v.dot(d); if (far > best[k].far) { best[k].far = far; best[k].at.copy(v) } })
    }
  })
  for (const { at } of best) if (!points.some((p) => p.distanceToSquared(at) < 1e-8)) points.push(at)
  return points
}

/** How wide a chandelier's cup is, which sits against the ceiling at y = 0. */
function cupRadius(scene, spec) {
  const low = spec.low[1] * 0.04
  const v = new Vector3()
  let r = 0
  scene.traverse((o) => {
    const p = o.geometry?.attributes.position
    if (p) for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.y > low) r = Math.max(r, Math.hypot(v.x, v.z)) }
  })
  return r
}

const loader = new GLTFLoader()

/** Fetches a light's model. The result can be used for any number of Lamps.
 *  @param {() => boolean} wanted false once the renderer is no longer in use */
export async function loadLamp(spec, renderer, wanted) {
  const { scene } = await loader.loadAsync(spec.model)
  const textures = new Set()
  scene.traverse((o) => {
    for (const v of Object.values(o.material ?? {})) if (v?.isTexture) { v.anisotropy = 4; textures.add(v) }
  })
  return {
    scene,
    points: outermost(scene),
    shadow: spec.hang === 'wall' && wanted() ? castShadow(renderer, scene, spec) : null,
    cup: spec.hang === 'ceiling' ? cupRadius(scene, spec) : 0,
    dispose() {
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() })
      textures.forEach((t) => { t.dispose(); t.source.data?.close?.() })
      this.shadow?.target.dispose()
    },
  }
}

// ---- one light, placed ----

/** Bulb colour through the glass: a tint, not a full dye. */
const through = (v) => 0.35 + 0.65 * v

export class Lamp {
  constructor(asset, spec) {
    this.asset = asset
    this.spec = spec
    this.group = new Group() // stands on the wall at its mounting point
    this.shown = { yaw: 0, pitch: 0 } // on its way to where it was turned to
    this.uniforms = {
      day: { value: new Vector3(1, 1, 1) }, power: { value: 1 }, tint: { value: new Vector3(1, 1, 1) },
      bulbs: { value: spec.bulbs.length }, bulb: { value: Array.from({ length: MOST_BULBS }, () => new Vector3()) },
      reach: { value: spec.shade[0] }, fade: { value: 1 },
    }
    this.root = asset.scene.clone(true)
    this.haze = 1
    this.group.add(this.root)
    this.materials = new Map()
    this.glasses = []
    for (const node of this.root.children) {
      const layers = []
      node.traverse((o) => {
        if (!o.isMesh) return
        o.material = this.finish(o.material)
        if (o.material.transparent) layers.push(o)
      })
      // What's furthest inside is drawn first, so each layer shows what's behind it.
      const depth = { 'glass-inside': 0, bulb: 1, glass: 2 }
      if (layers.length) this.glasses.push({ z: 0, layers: layers.sort((a, b) => depth[a.material.name] - depth[b.material.name]) })
    }
    this.extras = []
    if (asset.shadow) {
      const { l, r, t, b, target } = asset.shadow
      this.shadow = new Mesh(new PlaneGeometry(r - l, t - b), new ShaderMaterial({
        ...shadowShader, uniforms: { picture: { value: target.texture }, strength: { value: 0.4 } }, transparent: true, depthWrite: false,
      }))
      this.shadow.position.set((l + r) / 2, (t + b) / 2, 0.0005)
    } else if (asset.cup) {
      const r = asset.cup * 1.6
      this.shadow = new Mesh(new PlaneGeometry(r * 2, r * 2), new ShaderMaterial({
        ...contactShader, uniforms: { edge: { value: asset.cup / r }, strength: { value: 0.4 } }, transparent: true, depthWrite: false,
      }))
      this.shadow.rotation.x = Math.PI / 2 // facing down
      this.shadow.position.y = -0.0005
    }
    if (this.shadow) {
      this.shadow.renderOrder = 1
      this.root.add(this.shadow)
      this.extras.push(this.shadow)
    }
    // A faint haze of light around each glass, added over everything.
    this.halos = spec.bulbs.map(() => {
      const m = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
        ...haloShader, uniforms: { colour: { value: new Vector3() }, strength: { value: 0 } }, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      }))
      m.renderOrder = 1000
      this.group.add(m)
      this.extras.push(m)
      return m
    })
  }

  /** The model's own material, with this lamp's light added to it. */
  finish(source) {
    if (this.materials.has(source)) return this.materials.get(source)
    const kind = KIND[source.name] ?? 'brass'
    const { kind: glass, see } = source.userData
    if (glass === 'clear') this.haze = 0.45 // the bulb itself is in plain sight, so less of a glow around it
    const m = source.clone()
    m.emissive?.setScalar(0)
    m.emissiveMap = null
    m.defines = { ...m.defines }
    if (see) m.defines.SEE_THROUGH = 1
    if (kind === 'glow') m.defines.GLOW = source.name === 'filament' ? '9.0' : source.transparent ? '0.35' : '2.4'
    if (m.transparent) Object.assign(m, { depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor })
    const uniforms = { ...this.uniforms, soft: { value: SOFT[glass] ?? 1 }, warm: { value: WARM[glass] ?? 0.5 }, deep: { value: DEEP[glass] ?? 1 }, gain: { value: GAIN[glass] ?? 1.35 } }
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${COLOUR}\n${OWN_LIGHT}`)
        .replace('#include <clipping_planes_fragment>', 'if (fade < 1.0 && dots() >= fade) discard;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FACE_US}`)
        .replace('#include <opaque_fragment>', FINISH[kind])
        .replace(/#include <(tonemapping|colorspace|premultiplied_alpha)_fragment>/g, '')
    }
    m.customProgramCacheKey = () => `lamp-${kind}`
    this.materials.set(source, m)
    return m
  }

  /** Middle of the light in its own space, and the distance from there to its furthest point. */
  size() {
    const low = new Vector3(...this.spec.low)
    const middle = low.clone().add(new Vector3(...this.spec.high)).multiplyScalar(0.5)
    return { middle, radius: Math.max(...this.asset.points.map((p) => p.distanceTo(middle))) }
  }

  /** Takes in the light around it for the next frame.
   *  Returns what it gives the room: its bulbs and its wall, as seen from the camera. */
  light(camera, { ambient, power, tint, fade = 1 }) {
    const { spec, uniforms: u } = this
    this.group.updateMatrixWorld()
    const scale = this.group.scale.x
    const night = 1 - ambient
    u.day.value.set(ambient * (1 - 0.45 * night), ambient * (1 - 0.28 * night), ambient)
    u.power.value = power
    u.fade.value = fade
    u.tint.value.set(tint.r, tint.g, tint.b)
    u.reach.value = spec.shade[0] * scale
    const colour = new Vector3(tint.r * through(spec.light[0]), tint.g * through(spec.light[1]), tint.b * through(spec.light[2]))
    const share = 1 / Math.sqrt(spec.bulbs.length)
    const bulbs = spec.bulbs.map((b, i) => {
      const halo = this.halos[i]
      const world = new Vector3(...b).applyMatrix4(this.root.matrixWorld)
      halo.position.copy(this.group.worldToLocal(world.clone()))
      halo.quaternion.copy(this.group.quaternion).invert().multiply(camera.quaternion)
      halo.scale.setScalar(spec.shade[1] * 2.7)
      halo.updateMatrixWorld()
      halo.material.uniforms.colour.value.copy(colour)
      halo.material.uniforms.strength.value = fade * power * (0.3 - 0.2 * ambient) * share * this.haze
      return u.bulb.value[i].copy(world).applyMatrix4(camera.matrixWorldInverse).clone()
    })
    this.glasses.forEach((g, i) => { g.z = bulbs[i].z })
    if (this.shadow) this.shadow.material.uniforms.strength.value = fade * (0.1 + 0.34 * ambient)
    const seen = (x, y, z) => new Vector3(x, y, z).applyQuaternion(this.group.quaternion).transformDirection(camera.matrixWorldInverse)
    // A plane through a point of the lamp: its normal, and how far along that it is from the camera.
    const plane = (normal, z) => {
      const p = new Vector3(0, 0, z).applyMatrix4(this.root.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
      return { normal, wall: normal.dot(p), facing: normal.dot(p.normalize()) }
    }
    // What it lights first: its wall, or for a chandelier the ceiling, and a wall some way behind it.
    const ceiling = spec.hang === 'ceiling'
    const own = plane(ceiling ? seen(0, -1, 0) : seen(0, 0, 1), 0)
    const behind = ceiling && plane(seen(0, 0, 1), -0.9)
    // Level with the ceiling there is none to see, but its light still falls on the wall.
    if (ceiling) own.facing = Math.min(own.facing, -1)
    const back = behind ? new Vector4(behind.normal.x, behind.normal.y, behind.normal.z, behind.wall) : new Vector4()
    return { ...own, back, up: seen(0, 1, 0), bulbs, colour, share, scale }
  }

  dispose() {
    this.group.removeFromParent()
    this.materials.forEach((m) => m.dispose())
    this.extras.forEach((m) => { m.material.dispose(); m.geometry.dispose() })
  }
}

/** Orders see-through glass from far to near, across all the lamps in view. */
export function sortGlass(lamps) {
  lamps.flatMap((l) => l.glasses)
    .sort((a, b) => a.z - b.z)
    .forEach((g, i) => g.layers.forEach((m, k) => { m.renderOrder = 10 + i * 4 + k }))
}
