import { useId, useState } from 'react'
import { Link } from 'react-router'

// The usual rule: a room's length plus its width, in feet, is about the chandelier's width in inches.
export function sizeFor({ length, width, ceiling }) {
  const l = Math.min(60, Math.max(6, Number(length) || 0))
  const w = Math.min(60, Math.max(6, Number(width) || 0))
  const c = Math.min(30, Math.max(7, Number(ceiling) || 0))
  // The fixture's own height: about 2.5 to 3 inches for each foot of ceiling.
  return { length: l, width: w, ceiling: c, across: Math.round(l + w), tall: [Math.round(c * 2.5), Math.round(c * 3)] }
}

export default function SizeTool({ withTable = false }) {
  const id = useId()
  const [room, setRoom] = useState({ length: '16', width: '14', ceiling: '9' })
  const [table, setTable] = useState(true)
  const size = sizeFor(room)
  const field = (name, label, min, max) => (
    <label className="size__field" htmlFor={`${id}-${name}`}>
      {label}
      <span>
        <input id={`${id}-${name}`} type="number" inputMode="decimal" min={min} max={max} step="0.5" value={room[name]} onChange={(e) => setRoom({ ...room, [name]: e.target.value })} onBlur={() => setRoom({ ...room, [name]: String(size[name]) })} />
        ft
      </span>
    </label>
  )

  // Everything below is drawn to scale: one foot is `k` units.
  const k = Math.min(300 / size.length, 190 / size.ceiling)
  const roomW = size.length * k
  const roomH = size.ceiling * k
  const x = 170 - roomW / 2
  const floor = 222
  const top = floor - roomH
  const lampW = (size.across / 12) * k
  const lampH = (size.tall[0] / 12) * k
  // Over a table the lowest point is 33 in above it (a table is 30 in); elsewhere it clears 7 ft.
  const bottom = floor - (table ? (30 + 33) / 12 : Math.min(7, size.ceiling - size.tall[0] / 12)) * k
  const tableW = Math.min(7, size.length * 0.5) * k

  return (
    <div className="size">
      <div className="size__form">
        <div className="size__fields">
          {field('length', 'Room length', 6, 60)}
          {field('width', 'Room width', 6, 60)}
          {withTable && field('ceiling', 'Ceiling height', 7, 30)}
        </div>
        {withTable && (
          <div className="seg size__where" role="group" aria-label="Where it hangs">
            <button type="button" aria-pressed={table} onClick={() => setTable(true)}>
              Over a table
            </button>
            <button type="button" aria-pressed={!table} onClick={() => setTable(false)}>
              Open floor
            </button>
          </div>
        )}
        <p className="size__answer" role="status">
          Look for a chandelier about <strong>{size.across}&nbsp;in</strong> wide
          {withTable && (
            <>
              {' '}
              and {size.tall[0]} to {size.tall[1]} in tall. {table ? 'Hang its lowest point 30 to 36 in above the table.' : 'Keep its lowest point at least 7 ft above the floor.'}
            </>
          )}
          {!withTable && '.'}
        </p>
        {!withTable && (
          <Link to="/size-guide" className="link">
            Heights, sconces and more in the size guide
          </Link>
        )}
      </div>
      <svg className="size__plan" viewBox="0 0 340 250" role="img" aria-label={`A ${size.length} foot long room with a chandelier ${size.across} inches wide, to scale`}>
        <rect x={x} y={top} width={roomW} height={roomH} className="size__room" />
        <line x1={x} x2={x + roomW} y1={floor} y2={floor} className="size__floor" />
        <line x1="170" x2="170" y1={top} y2={bottom - lampH} className="size__chain" />
        <g className="size__lamp">
          <path d={`M170 ${bottom - lampH} V${bottom} M${170 - lampW / 2} ${bottom - lampH * 0.45} Q${170 - lampW / 4} ${bottom} 170 ${bottom - lampH * 0.25} Q${170 + lampW / 4} ${bottom} ${170 + lampW / 2} ${bottom - lampH * 0.45}`} />
          {[-0.5, -0.25, 0.25, 0.5].map((at) => (
            <circle key={at} cx={170 + lampW * at} cy={bottom - lampH * (Math.abs(at) === 0.5 ? 0.62 : 0.42)} r={Math.max(2.5, lampW * 0.07)} />
          ))}
        </g>
        {(table || !withTable) && <path d={`M${170 - tableW / 2} ${floor - 2.5 * k} H${170 + tableW / 2} M${170 - tableW * 0.4} ${floor - 2.5 * k} V${floor} M${170 + tableW * 0.4} ${floor - 2.5 * k} V${floor}`} className="size__table" />}
        <g className="size__label">
          <path d={`M${170 - lampW / 2} ${top - 8} v-6 H${170 + lampW / 2} v6`} />
          <text x="170" y={top - 20} textAnchor="middle">
            {size.across} in
          </text>
          <text x="170" y={floor + 18} textAnchor="middle">
            {size.length} ft
          </text>
        </g>
      </svg>
    </div>
  )
}
