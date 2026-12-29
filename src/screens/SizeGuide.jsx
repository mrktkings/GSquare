import { Link } from 'react-router'
import SizeTool from '../components/SizeTool.jsx'
import usePageTitle from '../hooks/usePageTitle.js'

const HEIGHTS = [
  ['Over a dining table', '30 to 36 in above the table, plus 3 in for each foot of ceiling over 8 ft'],
  ['Foyer or open floor', 'At least 7 ft above the floor'],
  ['Hallway', '60 to 66 in up, 8 to 10 ft apart'],
  ['Bathroom mirror', '60 to 66 in up, 36 to 40 in apart'],
  ['Beside a bed', '50 to 60 in up'],
  ['Fireplace or painting', 'Level with the middle of the painting, 6 to 12 in from its edge'],
]

export default function SizeGuide() {
  usePageTitle('Size and height guide')
  return (
    <div className="wrap guide">
      <div className="page-head">
        <h1>Size guide</h1>
      </div>
      <SizeTool withTable />
      <section className="guide__heights">
        <h2>How high to hang it</h2>
        <dl className="specs specs--wide">
          {HEIGHTS.map(([where, how]) => (
            <div key={where}>
              <dt>{where}</dt>
              <dd>{how}</dd>
            </div>
          ))}
        </dl>
        <p className="soft">Rules of thumb. Measure chandeliers to the lowest point, and sconces from the floor to the middle of the backplate.</p>
        <p>
          Not sure? <Link to="/contact">Ask us</Link>.
        </p>
      </section>
    </div>
  )
}
