import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

const TICKS = 21
// The knob turns through 270°, from "off" at lower left to "full" at lower right.
const angle = (level) => -135 + level * 270

// The home page's room. The brass dimmer turns its lights up and down: the lit photo sits on top
// of the same photo with the lights off, and the dimmer sets how much of it shows.
export default function DimmerHero() {
  const still = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches).current
  const [level, setLevel] = useState(still ? 1 : 0)
  const [loaded, setLoaded] = useState(0)
  const touched = useRef(false)

  // Once both photos are in, the lights come up by themselves, unless someone has the dimmer.
  useEffect(() => {
    if (still || loaded < 2) return
    let frame
    // Slow and gentle, like a real dimmer.
    const start = performance.now() + 350
    const step = (now) => {
      if (touched.current) return
      const t = Math.min(1, Math.max(0, (now - start) / 1900))
      setLevel(1 - (1 - t) ** 3)
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [loaded, still])

  const picture = (name, className, style, priority) => (
    <picture className={className} style={style}>
      <source media="(max-width: 700px)" srcSet={`/media/site/${name.replace('living', 'living-phone')}.webp`} />
      <img src={`/media/site/${name}.webp`} alt="" width="1600" height="1200" {...(priority && { fetchpriority: priority })} onLoad={() => setLoaded((n) => n + 1)} onError={() => setLoaded((n) => n + 1)} />
    </picture>
  )

  const percent = Math.round(level * 100)
  return (
    <section className="hero" style={{ '--lit': level }}>
      {picture('living-off', 'hero__room')}
      {picture('living', 'hero__room hero__room--lit', undefined, 'high')}
      <div className="hero__shade" />
      <div className="wrap hero__content">
        <div className="hero__text">
          <h1>Antique brass lights, in the glass you choose</h1>
          <p>Twelve brass designs, cast and finished by hand in India. Pair each one with mosaic, amber, cut or frosted glass.</p>
          <div className="hero__actions">
            <Link to="/shop" className="btn btn--light">
              Shop all lighting
            </Link>
            <a href="#pair" className="btn btn--ghost">
              Pair brass and glass
            </a>
          </div>
        </div>
        <div className="dimmer">
          <div className="dimmer__dial">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              {Array.from({ length: TICKS }, (_, i) => {
                const at = i / (TICKS - 1)
                return <line key={i} x1="60" y1="5" x2="60" y2="12" className={level > 0.005 && at <= level + 0.001 ? 'is-lit' : ''} transform={`rotate(${angle(at)} 60 60)`} />
              })}
            </svg>
            <span className="dimmer__knob" style={{ transform: `rotate(${angle(level)}deg)` }} />
            <input
              type="range"
              min="0"
              max="100"
              value={percent}
              aria-label="Dim the lights in the photo"
              aria-valuetext={percent === 0 ? 'Off' : percent === 100 ? 'Full' : `${percent}%`}
              onPointerDown={() => (touched.current = true)}
              onChange={(e) => {
                touched.current = true
                setLevel(Number(e.target.value) / 100)
              }}
            />
          </div>
          <span className="dimmer__label" aria-hidden="true">
            Dimmer
          </span>
        </div>
      </div>
    </section>
  )
}
