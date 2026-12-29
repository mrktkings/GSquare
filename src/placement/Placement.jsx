// "See it in your room": point the camera at a wall (or use a photo), tap where the light should go,
// then turn the room down and see what it does. Covers the whole screen; load it lazily.
import { useCallback, useEffect, useRef, useState } from 'react'
import useModal from '../hooks/useModal.js'
import { Engine, MAX_LAMPS } from './engine.js'
import { ANGLES, DESIGNS, ROOMS, SPECS, glassesOf, specFor } from './lamps.js'
import { Icon } from './icons.jsx'
import Panel from './Panel.jsx'
import './placement.css'

const MAX_PHOTO = 2048
const LOST = 'That light couldn’t be loaded. Check your connection and try again.'
const SHOT = 72 // size of the little pictures on the angle buttons
const TOLD = 6000 // milliseconds that a new light's note stays up
const WARMTH = [[2700, 'Warm'], [4000, 'Neutral'], [6000, 'Cool']]

/** Reads a picture into a canvas, the right way up and no bigger than needed. */
async function readPicture(src) {
  const img = new Image()
  img.src = src
  await img.decode()
  const k = Math.min(1, MAX_PHOTO / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.naturalWidth * k)
  canvas.height = Math.round(img.naturalHeight * k)
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

function cameraProblem(error) {
  if (error?.name === 'NotAllowedError') return 'The camera is blocked for this site. Allow it in your browser’s settings, or use a photo of your room.'
  if (error?.name === 'NotFoundError' || error?.name === 'OverconstrainedError') return 'No camera was found on this device. Use a photo of your room instead.'
  if (error?.name === 'NotReadableError') return 'Another app is using the camera. Close it and try again, or use a photo of your room.'
  return 'The camera could not be opened. Use a photo of your room instead.'
}

/** What to say while the camera follows the room. Nothing, when all is well. */
function advice(follow, hung, away) {
  if (follow === 'dark') return 'It’s too dark to see the room. Turn on a light.'
  if (follow === 'plain') return 'Show more of the room, like a corner or a door.'
  if (!hung) return ''
  if (follow === 'lost') return 'Point back to where the light was.'
  return away ? 'Follow the arrow to your light.' : ''
}

export default function Placement({ product, glassId, onClose, onChoose }) {
  const [spec, setSpec] = useState(() => specFor(product?.slug, glassId)) // the light being placed or changed
  const [view, setView] = useState('start') // start, room, model
  const [live, setLive] = useState(false)
  const [shots, setShots] = useState([]) // the light from each angle, for the buttons
  const [angle, setAngle] = useState(null) // the one chosen in the 3D view, until it's turned by hand
  const [waiting, setWaiting] = useState(false) // for a light to load
  const [placing, setPlacing] = useState(true)
  const [scene, setScene] = useState({ picked: null, lamps: [] })
  const [ambient, setAmbient] = useState(0.45)
  const [on, setOn] = useState(true)
  const [kelvin, setKelvin] = useState(2700)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [broken, setBroken] = useState(false) // no WebGL
  const [dragging, setDragging] = useState(false)
  const [follow, setFollow] = useState('off') // how well the light holds on to the room in the live camera
  const [away, setAway] = useState(false) // the light is out of the picture
  const [told, setTold] = useState(true) // that a light stays where it's put

  const dialog = useModal(() => onClose?.())
  const canvas = useRef(null)
  const video = useRef(null)
  const outline = useRef(null)
  const arrow = useRef(null)
  const engine = useRef(null)
  const stream = useRef(null)
  const picked = scene.lamps.find((l) => l.id === scene.picked)

  // ---- opening and closing ----

  useEffect(() => {
    let e
    try {
      e = new Engine(canvas.current, setScene, (box, way) => {
        const el = outline.current
        if (el) el.hidden = !box
        if (el && box) {
          const [l, t, r, b] = box
          el.style.cssText = `left:${l * 100}%;top:${t * 100}%;width:${(r - l) * 100}%;height:${(b - t) * 100}%`
        }
        setAway(way != null)
        arrow.current?.style.setProperty('--way', `${way ?? 0}deg`)
      }, setFollow)
    } catch {
      setBroken(true)
      setNote('This browser can’t draw 3D pictures. Try another browser, or update this one.')
      return
    }
    engine.current = e
    return () => {
      e.dispose()
      engine.current = null
      stream.current?.getTracks().forEach((t) => t.stop())
      stream.current = null
    }
  }, [])

  useEffect(() => { engine.current?.set({ ambient, kelvin, power: on ? 1 : 0 }) }, [ambient, kelvin, on])

  // The chosen light also stands ready by itself: for the 3D view and for the angle buttons.
  useEffect(() => {
    const e = engine.current
    if (!e) return
    let old = false
    e.stand(spec).then(
      () => { if (!old && e.solo.lamp?.spec === spec) setShots(e.pictures(ANGLES[spec.hang], SHOT)) },
      () => { if (!old) setNote(LOST) },
    )
    return () => { old = true }
  }, [spec])

  // Choosing an angle, or another design, always brings the whole light back into view.
  const look = (a) => { setAngle(a); engine.current?.turn({ ...a, zoom: 1 }) }
  useEffect(() => { look(ANGLES[spec.hang][spec.hang === 'wall' ? 1 : 0]) }, [spec.hang])
  useEffect(() => { engine.current?.turn({ zoom: 1 }) }, [spec.design])
  useEffect(() => { engine.current?.alone(view === 'model') }, [view])

  // The outline has only just appeared, so it needs a frame to be put in its place.
  useEffect(() => { engine.current?.draw() }, [scene.picked, view])

  const stopCamera = () => {
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
    engine.current?.closeCamera()
    setLive(false)
  }

  // ---- choosing a room ----

  const enter = () => {
    setNote('')
    setView('room')
    if (!engine.current.lamps.length) setPlacing(true)
  }

  const useCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setNote(window.isSecureContext ? cameraProblem() : 'Browsers only open the camera on a secure (https) page. Use a photo of your room instead.')
      return
    }
    setBusy(true)
    setNote('')
    // Straight from the tap, because iPhones insist on it.
    const ready = engine.current.openCamera()
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      })
      if (!engine.current) { s.getTracks().forEach((t) => t.stop()); return }
      stream.current?.getTracks().forEach((t) => t.stop())
      stream.current = s
      const v = video.current
      v.srcObject = s
      await v.play()
      if (!v.videoWidth) await new Promise((ok) => { v.onloadeddata = ok })
      await ready
      if (!engine.current?.live) return
      engine.current.follow(v)
      setLive(true)
      enter()
    } catch (error) {
      engine.current?.closeCamera()
      setNote(cameraProblem(error))
    } finally {
      setBusy(false)
    }
  }

  const usePicture = async (src, about) => {
    setBusy(true)
    try {
      const picture = await readPicture(src)
      if (!engine.current) return
      stopCamera()
      engine.current.setRoom(picture, about)
      enter()
    } catch {
      setNote('That picture couldn’t be opened. Try a JPG or PNG.')
    } finally {
      setBusy(false)
    }
  }

  const useFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const url = URL.createObjectURL(file)
    await usePicture(url)
    URL.revokeObjectURL(url)
  }

  const freeze = async () => {
    await engine.current.freeze()
    stopCamera()
  }

  // ---- placing and changing lights ----

  const place = useCallback(async (x, y, choice = spec, settings) => {
    if (!engine.current) return
    setWaiting(true)
    try {
      await engine.current.add(choice, x, y, settings)
      setPlacing(false)
      if (engine.current?.live) setTold(false)
    } catch {
      setNote(LOST)
    } finally {
      setWaiting(false)
    }
  }, [spec])

  const choose = async (next) => {
    setSpec(next)
    if (placing || !scene.picked) return
    try { await engine.current.swap(scene.picked, next) } catch { setNote(LOST) }
  }

  const pick = (id) => {
    engine.current.pick(id)
    const lamp = engine.current.find(id)
    if (lamp) setSpec(lamp.spec)
  }

  const addPair = () => {
    const e = engine.current
    const lamp = e.find(scene.picked)
    const [x, y] = e.where(lamp)
    // On the other side of the picture, as you'd hang a pair either side of a bed or mirror.
    const other = Math.abs(x - 0.5) < 0.12 ? x + 0.25 : 1 - x
    place(other, y, lamp.spec, { size: lamp.size, yaw: lamp.yaw, pitch: lamp.pitch })
  }

  // One finger drags a light; two fingers resize it. A tap on the wall moves the light there.
  // In the 3D view, one finger turns it and two bring it closer.
  const touches = useRef(new Map())
  const drag = useRef(null)
  const point = (e) => {
    const r = canvas.current.getBoundingClientRect()
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]
  }
  const spread = () => {
    const [a, b] = [...touches.current.values()]
    return Math.hypot(a[0] - b[0], a[1] - b[1])
  }
  const down = (e) => {
    const e3 = engine.current
    if (e.button || !e3) return
    try { canvas.current.setPointerCapture(e.pointerId) } catch { /* the pointer has already gone */ }
    touches.current.set(e.pointerId, [e.clientX, e.clientY])
    if (view === 'model') {
      const { yaw, pitch, zoom } = e3.solo
      drag.current = touches.current.size === 2 ? { pinch: spread(), zoom } : { x: e.clientX, y: e.clientY, yaw, pitch }
      return
    }
    if (touches.current.size === 2) {
      const lamp = e3.find(e3.picked)
      drag.current = lamp ? { pinch: spread(), size: lamp.size, moved: true } : null
      return
    }
    const [x, y] = point(e)
    const hit = placing ? null : e3.at(x, y)
    drag.current = { x: e.clientX, y: e.clientY, moved: false, hit }
    if (hit) {
      pick(hit)
      const [lx, ly] = e3.where(e3.find(hit))
      drag.current.gap = [lx - x, ly - y]
      setDragging(true)
    }
  }
  const moveTo = (e) => {
    if (!touches.current.has(e.pointerId)) return
    touches.current.set(e.pointerId, [e.clientX, e.clientY])
    const d = drag.current
    if (!d) return
    if (view === 'model') {
      if (d.pinch) { if (touches.current.size === 2) engine.current.turn({ zoom: (d.zoom * spread()) / d.pinch }); return }
      setAngle(null)
      engine.current.turn({ yaw: d.yaw + (e.clientX - d.x) * 0.45, pitch: d.pitch + (e.clientY - d.y) * 0.35 }, true)
      return
    }
    if (d.pinch) {
      if (touches.current.size === 2) engine.current.change(scene.picked, { size: (d.size * spread()) / d.pinch })
      return
    }
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) d.moved = true
    if (d.hit && d.moved) {
      const [x, y] = point(e)
      engine.current.move(d.hit, x + d.gap[0], y + d.gap[1], true)
    }
  }
  const up = (e) => {
    touches.current.delete(e.pointerId)
    const d = drag.current
    if (touches.current.size) return
    drag.current = null
    setDragging(false)
    if (d?.hit && d.moved) engine.current.letGo(d.hit)
    if (!d || view === 'model' || d.moved || d.hit || e.type === 'pointercancel') return
    const [x, y] = point(e)
    if (placing) { if (!waiting) place(x, y) }
    else if (scene.picked) engine.current.move(scene.picked, x, y)
  }

  useEffect(() => {
    // React listens to the wheel passively, which would let the page scroll as well.
    const el = canvas.current
    const wheel = (e) => {
      const { showing, solo } = engine.current ?? {}
      if (solo && showing === solo) {
        e.preventDefault()
        engine.current.turn({ zoom: solo.zoom * Math.exp(-e.deltaY * 0.001) })
        return
      }
      const lamp = engine.current?.find(engine.current.picked)
      if (!lamp) return
      e.preventDefault()
      engine.current.change(lamp.id, { size: lamp.size * Math.exp(-e.deltaY * 0.001) })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const keys = (e) => {
    const e3 = engine.current
    if (view === 'model') {
      const { yaw, pitch, zoom } = e3.solo
      const by = { ArrowLeft: { yaw: yaw - 15 }, ArrowRight: { yaw: yaw + 15 }, ArrowUp: { pitch: pitch - 10 }, ArrowDown: { pitch: pitch + 10 }, '+': { zoom: zoom * 1.1 }, '=': { zoom: zoom * 1.1 }, '-': { zoom: zoom / 1.1 } }[e.key]
      if (!by) return
      e.preventDefault()
      if (!by.zoom) setAngle(null)
      e3.turn(by)
      return
    }
    if (placing && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (!waiting) place(0.5, spec.hang === 'ceiling' ? 0.08 : 0.4); return }
    const lamp = e3?.find(scene.picked)
    if (!lamp) return
    const step = e.shiftKey ? 0.05 : 0.01
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
    if (by) { const [x, y] = e3.where(lamp); e3.move(lamp.id, x + by[0], y + by[1]) }
    else if (e.key === '+' || e.key === '=') e3.change(lamp.id, { size: lamp.size * 1.06 })
    else if (e.key === '-') e3.change(lamp.id, { size: lamp.size / 1.06 })
    else if (e.key === 'Delete' || e.key === 'Backspace') e3.remove(lamp.id)
    else return
    e.preventDefault()
  }

  useEffect(() => { if (view === 'room' && !scene.lamps.length) setPlacing(true) }, [scene.lamps.length, view])

  const savePicture = async () => {
    const blob = await engine.current.photo()
    if (!blob) { setNote('The picture couldn’t be saved. Try again.'); return }
    const file = new File([blob], 'my-room-g-square.jpg', { type: 'image/jpeg' })
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }) } catch (error) { if (error.name !== 'AbortError') setNote('The picture couldn’t be shared. Try again.') }
      return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  }

  // Said once, for a while: the light belongs to the room now, not to the screen.
  useEffect(() => {
    if (told || follow !== 'held') return
    const t = setTimeout(() => setTold(true), TOLD)
    return () => clearTimeout(t)
  }, [told, follow])

  const ceiling = spec.hang === 'ceiling'
  const tip = live && !dragging ? advice(follow, scene.lamps.length > 0 && !placing, away) : ''
  const inRoom = view === 'room'
  const inModel = view === 'model'
  const angles = (chosen, onPick) => (
    <div className="plc-angles" role="group" aria-label="Angle">
      {ANGLES[spec.hang].map((a, i) => (
        <button key={a.name} type="button" aria-pressed={chosen?.yaw === a.yaw && chosen?.pitch === a.pitch} onClick={() => onPick(a)}>
          <span>{shots[i] && <img src={shots[i]} alt="" width={SHOT} height={SHOT} />}</span>{a.name}
        </button>
      ))}
    </div>
  )

  return (
    <div ref={dialog} className={`plc plc-${view}`} role="dialog" aria-modal="true" aria-label="See it in your room">
      <header className="plc-bar">
        <button type="button" className="plc-icon" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        <div className="plc-tabs" role="group" aria-label="View">
          <button type="button" aria-pressed={view !== 'model'} onClick={() => setView(engine.current?.source ? 'room' : 'start')}>In your room</button>
          <button type="button" aria-pressed={view === 'model'} onClick={() => setView('model')}>In 3D</button>
        </div>
        {inRoom ? (
          <button type="button" className="plc-icon" onClick={savePicture} disabled={!scene.lamps.length} aria-label="Save picture"><Icon name="save" /></button>
        ) : <span className="plc-icon" />}
      </header>

      <div className="plc-stage">
        <canvas
          ref={canvas} tabIndex={view === 'start' ? -1 : 0} role="img" onKeyDown={keys}
          aria-label={inModel ? `${spec.designName}, ${spec.glassName}, in 3D. Drag or use the arrow keys to turn it, plus and minus to bring it closer.` : 'Your room. Tap to place the light. With a keyboard: Enter places it, arrow keys move it, plus and minus resize it, Delete removes it.'}
          onPointerDown={down} onPointerMove={moveTo} onPointerUp={up} onPointerCancel={up}
        />
        <video ref={video} playsInline muted aria-hidden="true" />
        {inRoom && picked && <div ref={outline} className={`plc-outline${dragging || scene.lamps.length > 1 ? ' is-on' : ''}`} aria-hidden="true" />}
        {inRoom && live && <div ref={arrow} className="plc-way" hidden={!away || dragging} aria-hidden="true"><Icon name="way" /></div>}
        {inRoom && (placing || waiting || tip || (live && !told && follow === 'held')) && (
          <p className="plc-hint" role="status">
            {waiting ? 'Loading the light…'
              : placing ? <>{ceiling ? 'Tap the ceiling' : 'Tap the wall'}{tip && <small>{tip}</small>}</>
              : tip || 'It stays there. Walk around it.'}
          </p>
        )}
        {inRoom && (
          <div className="plc-tools">
            {live && <button type="button" onClick={freeze}><Icon name="hold" />Hold this view</button>}
            <button type="button" onClick={() => { stopCamera(); setView('start') }}><Icon name="room" />Change room</button>
          </div>
        )}
        {inModel && <p className="plc-hint" role="status">{shots.length ? 'Drag to turn' : 'Loading the light…'}</p>}
        {inModel && !ceiling && <OnMyWall spec={spec} />}
        {view === 'start' && (
          <div className="plc-begin">
            <div className="plc-ways">
              <h2>See it in your room</h2>
              <p>Point at the {ceiling ? 'ceiling' : 'wall'}, then tap where the light goes.</p>
              <button type="button" className="plc-main" onClick={useCamera} disabled={busy || broken}><Icon name="camera" />{busy ? 'Opening…' : 'Use my camera'}</button>
              <label className="plc-second"><Icon name="photo" />Use a photo<input type="file" accept="image/*" disabled={busy || broken} onChange={useFile} /></label>
              <p className="plc-small">Nothing is uploaded.</p>
            </div>
            <div className="plc-samples">
              <h3>Or try a sample room</h3>
              <div>
                {[...ROOMS].sort((a, b) => (b.for === spec.hang) - (a.for === spec.hang)).map((r) => (
                  <button key={r.id} type="button" disabled={busy || broken} onClick={() => usePicture(`/media/lights/rooms/${r.id}.webp`, { turn: r.turn, straight: true })}>
                    <img src={`/media/lights/rooms/${r.id}-small.webp`} alt="" width="240" height="180" />{r.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        {note && <p className="plc-note" role="alert">{note}<button type="button" onClick={() => setNote('')} aria-label="Dismiss"><Icon name="close" /></button></p>}
      </div>

      {view !== 'start' && (
        <Panel label={inRoom && (!picked || placing) ? 'Room light and bulb color' : inRoom ? 'Size, angle and light' : 'Angle and light'} moving={dragging || placing}>
          <section className="plc-pick" aria-label="Choose a light">
            <div className="plc-name">
              <label><span className="plc-hide">Design</span>
                <select value={spec.design} onChange={(e) => choose(glassesOf(e.target.value).find((s) => s.glass === spec.glass) ?? glassesOf(e.target.value)[0])}>
                  {DESIGNS.map((d) => <option key={d} value={d}>{glassesOf(d)[0].designName}</option>)}
                </select><Icon name="down" />
              </label>
              <span>{spec.glassName}</span>
              {onChoose && <button type="button" onClick={() => onChoose({ slug: spec.design, glassId: spec.glass })}>View light</button>}
            </div>
            <div className="plc-glasses" role="group" aria-label="Glass">
              {glassesOf(spec.design).map((s) => (
                <button key={s.key} type="button" aria-pressed={s.key === spec.key} aria-label={s.glassName} title={s.glassName} onClick={() => choose(SPECS[s.key])}>
                  <img src={s.thumb} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          </section>
          {inModel && <section className="plc-fit" aria-label="Position">{angles(angle, look)}</section>}
          {inRoom && picked && !placing && (
            <section className="plc-fit" aria-label="Position">
              {angles(picked, (a) => engine.current.change(picked.id, { yaw: a.yaw, pitch: a.pitch }))}
              <label className="plc-range"><span>Size</span>
                <input type="range" min="-1.2" max="1.2" step="0.01" value={Math.log(picked.size)} onChange={(e) => engine.current.change(picked.id, { size: Math.exp(+e.target.value) })} aria-valuetext={`${Math.round(picked.size * 100)}%`} />
              </label>
              <div className="plc-acts">
                <button type="button" onClick={addPair} disabled={scene.lamps.length >= MAX_LAMPS}><Icon name="pair" />Make a pair</button>
                <button type="button" onClick={() => setPlacing(true)} disabled={scene.lamps.length >= MAX_LAMPS}><Icon name="add" />Add another</button>
                <button type="button" onClick={() => engine.current.remove(picked.id)}><Icon name="remove" />Remove</button>
              </div>
            </section>
          )}
          <section className="plc-light" aria-label="Light">
            <button type="button" className="plc-switch" role="switch" aria-checked={on} onClick={() => setOn(!on)}><i />Light {on ? 'on' : 'off'}</button>
            <label className="plc-range"><span><Icon name="moon" />Room light<Icon name="sun" /></span>
              <input type="range" min="0.05" max="1" step="0.01" value={ambient} onChange={(e) => setAmbient(+e.target.value)} aria-valuetext={ambient < 0.25 ? 'Night' : ambient < 0.6 ? 'Evening' : 'Day'} />
            </label>
            <div className="plc-seg" role="group" aria-label="Bulb color">
              {WARMTH.map(([k, name]) => <button key={k} type="button" aria-pressed={kelvin === k} onClick={() => setKelvin(k)}>{name}</button>)}
            </div>
          </section>
          <p className="plc-small">Sizes shown are approximate.</p>
        </Panel>
      )}
    </div>
  )
}

/** On phones that can, the light at its real size on the actual wall, using the phone's own AR. */
function OnMyWall({ spec }) {
  const el = useRef(null)
  const [ready, setReady] = useState(false)
  const [can, setCan] = useState(false)

  useEffect(() => {
    if (!matchMedia('(pointer: coarse)').matches) return
    let gone = false
    import('@google/model-viewer').then(() => { if (!gone) setReady(true) }, () => {})
    return () => { gone = true }
  }, [])

  useEffect(() => {
    const v = el.current
    if (!ready || !v) return
    const loaded = () => setCan(v.canActivateAR)
    v.addEventListener('load', loaded)
    return () => v.removeEventListener('load', loaded)
  }, [ready])

  return ready && (
    <>
      <model-viewer
        ref={el} class="plc-ar" src={spec.model} alt={`${spec.designName}, ${spec.glassName}`} loading="eager"
        ar="" ar-modes="webxr scene-viewer quick-look" ar-placement="wall" ar-scale="auto" shadow-intensity="0"
      >
        <span slot="ar-button" />
      </model-viewer>
      {can && <button type="button" className="plc-main" onClick={() => el.current.activateAR()}><Icon name="cube" />Put it on my wall</button>}
    </>
  )
}
