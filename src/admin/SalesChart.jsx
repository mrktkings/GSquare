import { useMemo, useState } from 'react'
import useMediaQuery from '../hooks/useMediaQuery.js'
import { plural, usd } from '../lib/format.js'

const at = (day) => new Date(`${day}T12:00:00`)
const say = (options) => (day) => at(day).toLocaleDateString('en-US', options)
const SHORT = say({ month: 'short', day: 'numeric' })
const LONG = say({ weekday: 'short', month: 'short', day: 'numeric' })
const MONTH = say({ month: 'short' })
const MONTH_YEAR = say({ month: 'long', year: 'numeric' })

// Days for a month or less, weeks for a quarter, months for a year, so the bars stay readable.
function group(days) {
  if (days.length <= 31) return days.map((d) => ({ ...d, tick: SHORT(d.day), title: LONG(d.day) }))
  const byMonth = days.length > 120
  const out = []
  for (const [i, d] of days.entries()) {
    const key = byMonth ? d.day.slice(0, 7) : Math.floor((i + (7 - (days.length % 7))) / 7)
    let last = out[out.length - 1]
    if (last?.key !== key) out.push((last = { key, first: d.day, sales: 0, orders: 0 }))
    last.sales += d.sales
    last.orders += d.orders
    last.day = d.day
  }
  return out.map((g) => ({ ...g, tick: byMonth ? MONTH(g.first) : SHORT(g.first), title: byMonth ? MONTH_YEAR(g.first) : `${SHORT(g.first)} to ${SHORT(g.day)}` }))
}

// A round number at or above the biggest bar, and steps of a quarter of it.
function scale(max) {
  if (!max) return [100000, 25000]
  const step = max / 4
  const power = 10 ** Math.floor(Math.log10(step))
  const nice = [1, 2, 2.5, 5, 10].find((n) => n * power >= step) * power
  return [nice * Math.ceil(max / nice), nice]
}
const money = (cents) => (cents >= 100000 ? `$${+(cents / 100000).toFixed(1)}k` : usd(cents))

const H = 260
const TOP = 12
const BASE = 228

export default function SalesChart({ days }) {
  const [table, setTable] = useState(false)
  const [hover, setHover] = useState(null)
  const phone = useMediaQuery('(max-width: 700px)')
  const bars = useMemo(() => group(days), [days])
  const W = phone ? 360 : 860
  const LEFT = 46
  const [top, step] = scale(Math.max(...bars.map((b) => b.sales)))
  const slot = (W - LEFT) / bars.length
  const width = Math.min(24, Math.max(4, slot - 4))
  const y = (v) => BASE - (v / top) * (BASE - TOP)
  const every = Math.ceil(bars.length / (phone ? 5 : 10))
  const on = hover != null ? bars[hover] : null

  if (table) {
    return (
      <div className="chart">
        <button type="button" className="link chart__toggle" onClick={() => setTable(false)}>
          Show as chart
        </button>
        <div className="chart__table">
          <table>
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Orders</th>
                <th scope="col">Sales</th>
              </tr>
            </thead>
            <tbody>
              {[...bars].reverse().map((b) => (
                <tr key={b.title}>
                  <th scope="row">{b.title}</th>
                  <td>{b.orders}</td>
                  <td>{usd(b.sales)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  const move = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - box.left) / box.width) * W - LEFT
    const i = Math.floor(x / slot)
    setHover(i >= 0 && i < bars.length ? i : null)
  }
  const onKey = (e) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!by) return
    e.preventDefault()
    setHover((i) => Math.min(bars.length - 1, Math.max(0, (i ?? (by > 0 ? -1 : bars.length)) + by)))
  }

  return (
    <div className="chart">
      <button type="button" className="link chart__toggle" onClick={() => setTable(true)}>
        Show as table
      </button>
      <div className="chart__plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Sales: ${plural(bars.length, 'bar')}, ${SHORT(days[0].day)} to ${SHORT(days[days.length - 1].day)}. Use the arrow keys to read them, or show them as a table.`}
          tabIndex={0}
          onPointerMove={move}
          onPointerDown={move}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={onKey}
        >
          {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
            <g key={v}>
              <line x1={LEFT} x2={W} y1={y(v)} y2={y(v)} className={v ? 'chart__grid' : 'chart__base'} />
              <text x={LEFT - 8} y={y(v) + 4} textAnchor="end">
                {money(v)}
              </text>
            </g>
          ))}
          {on && <rect x={LEFT + hover * slot} y={TOP} width={slot} height={BASE - TOP} className="chart__band" />}
          {bars.map((b, i) => {
            const x = LEFT + i * slot + (slot - width) / 2
            const h = Math.max(b.sales ? 2 : 0, BASE - y(b.sales))
            const r = Math.min(4, h, width / 2)
            return (
              <g key={b.title}>
                {h > 0 && <path className="chart__bar" d={`M${x} ${BASE} V${BASE - h + r} q0 ${-r} ${r} ${-r} h${width - 2 * r} q${r} 0 ${r} ${r} V${BASE} z`} />}
                {(bars.length - 1 - i) % every === 0 && (
                  <text x={LEFT + (i + 0.5) * slot} y={BASE + 20} textAnchor="middle">
                    {b.tick}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
        {on && (
          <div className="chart__tip" style={{ left: `${((LEFT + (hover + 0.5) * slot) / W) * 100}%`, '--shift': `${-((hover + 0.5) / bars.length) * 100}%` }}>
            <strong>{usd(on.sales)}</strong>
            <span>{plural(on.orders, 'order')}</span>
            <small>{on.title}</small>
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {on && `${on.title}: ${usd(on.sales)}, ${plural(on.orders, 'order')}`}
        </p>
      </div>
    </div>
  )
}
