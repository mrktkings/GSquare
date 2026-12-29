// The options for the room. On a phone they lie over the bottom of the picture, on a sheet that is
// pulled up or down, so the room gets the screen. On a wide screen they sit beside the picture and
// placement.css ignores everything here.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from './icons.jsx'

// low: only the handle. some: the first section (the light and its glasses). all: everything, scrolling.
const STOPS = ['low', 'some', 'all']
const TALLEST = 0.58 // of the room, so the light stays in sight while its options are open

/** `label` says what's further down; `moving` is true while the room itself is being touched. */
export default function Panel({ label, moving, children }) {
  const [stop, setStop] = useState('some')
  const [held, setHeld] = useState(false)
  const panel = useRef(null)
  const options = useRef(null)
  const pull = useRef(null) // the handle being dragged
  const swipe = useRef(null) // a finger on the options themselves
  const id = useId()

  const heights = () => {
    const [handle] = panel.current.children
    const [list] = options.current.children
    const below = parseFloat(getComputedStyle(options.current).paddingBottom) || 0
    const low = handle.offsetHeight + below
    const some = low + list.firstElementChild.offsetHeight
    return { low, some, all: Math.max(some, Math.min(low + list.offsetHeight, panel.current.parentElement.clientHeight * TALLEST)) }
  }

  // With everything open, how far the picture slides up to keep the chosen light in sight.
  const slide = (tall) => {
    const root = panel.current.parentElement
    const room = root.querySelector('.plc-stage')
    const light = root.querySelector('.plc-outline')
    const middle = light ? light.offsetTop + light.offsetHeight / 2 : root.classList.contains('plc-model') ? room.clientHeight / 2 : 0
    const seen = root.clientHeight - tall - room.offsetTop
    return Math.max(0, Math.min(middle - seen / 2, room.clientHeight - seen))
  }

  // The tools on the picture sit above --plc-cover, which only changes when the sheet has landed.
  useLayoutEffect(() => {
    const el = panel.current
    const root = el.parentElement
    const land = () => {
      if (pull.current) return
      const h = heights()
      el.style.setProperty('--plc-height', `${h[stop]}px`)
      root.style.setProperty('--plc-cover', `${Math.min(h[stop], h.some)}px`)
      root.style.setProperty('--plc-shift', `${stop === 'all' ? slide(h.all) : 0}px`)
    }
    if (stop !== 'all') options.current.scrollTop = 0
    land()
    const watch = new ResizeObserver(land)
    watch.observe(root)
    watch.observe(options.current.firstElementChild)
    return () => watch.disconnect()
  }, [stop, held])

  useEffect(() => {
    const root = panel.current.parentElement
    return () => { root.style.removeProperty('--plc-cover'); root.style.removeProperty('--plc-shift') }
  }, [])

  const step = (by) => setStop((now) => STOPS[Math.min(2, Math.max(0, STOPS.indexOf(now) + by))])
  // Placing or moving a light needs the room, not the options.
  useEffect(() => { if (moving) setStop((now) => (now === 'all' ? 'some' : now)) }, [moving])

  // ---- the handle ----

  const down = (e) => {
    if (e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pull.current = { y: e.clientY, from: panel.current.offsetHeight, heights: heights(), moved: false }
  }
  const move = (e) => {
    const p = pull.current
    if (!p) return
    if (!p.moved && Math.abs(e.clientY - p.y) < 6) return
    if (!p.moved) { p.moved = true; setHeld(true) }
    p.now = Math.min(p.heights.all, Math.max(p.heights.low, p.from + p.y - e.clientY))
    panel.current.style.setProperty('--plc-height', `${p.now}px`)
  }
  const up = (e) => {
    const p = pull.current
    pull.current = null
    if (!p?.moved) return
    // The nearest stop, but a clear pull always moves it at least one.
    const nearest = STOPS.reduce((best, s) => (Math.abs(p.heights[s] - p.now) < Math.abs(p.heights[best] - p.now) ? s : best))
    if (nearest !== stop || Math.abs(p.now - p.from) < 32) setStop(nearest)
    else step(Math.sign(p.now - p.from))
    setHeld(false)
    // The click that follows a drag isn't a tap.
    swipe.current = { dragged: e.timeStamp }
  }
  const tap = (e) => {
    if (swipe.current?.dragged && e.timeStamp - swipe.current.dragged < 80) return
    setStop(stop === 'all' ? 'some' : 'all')
  }
  const keys = (e) => {
    const by = { ArrowUp: 1, ArrowDown: -1 }[e.key]
    if (!by) return
    e.preventDefault()
    step(by)
  }

  // ---- swiping the options themselves: up opens the sheet, down from the top lowers it ----

  const scrolled = () => { if (stop === 'some' && options.current.scrollTop > 6) setStop('all') }
  const touch = (e) => {
    const [t] = e.touches
    swipe.current = e.touches.length === 1 && e.target.type !== 'range' ? { x: t.clientX, y: t.clientY, top: options.current.scrollTop <= 0 } : null
  }
  const touching = (e) => {
    const s = swipe.current
    if (!s?.top) return
    const y = e.touches[0].clientY - s.y
    if (y < 44 || y < 1.5 * Math.abs(e.touches[0].clientX - s.x)) return
    swipe.current = null
    step(-1)
  }

  return (
    <div ref={panel} className={`plc-panel is-${stop}${held ? ' is-held' : ''}`}>
      <button
        type="button" className="plc-handle" aria-expanded={stop === 'all'} aria-controls={id}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={tap} onKeyDown={keys}
      >
        <span>{stop === 'all' ? 'Show less' : label}<Icon name="down" /></span>
      </button>
      <div ref={options} id={id} className="plc-options" onScroll={scrolled} onTouchStart={touch} onTouchMove={touching}>
        <div>{children}</div>
      </div>
    </div>
  )
}
