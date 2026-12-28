import { Link } from 'react-router'
import SizeTool from '../components/SizeTool.jsx'
import usePageTitle from '../hooks/usePageTitle.js'

const HEIGHTS = [
  ['Over a dining table', 'Lowest point 30 to 36 in above the table. Add 3 in for each foot of ceiling over 8 ft.'],
  ['Foyer or open floor', 'Lowest point at least 7 ft above the floor.'],
  ['Hallway sconces', '60 to 66 in from the floor to the middle of the backplate, 8 to 10 ft apart.'],
  ['Either side of a bathroom mirror', '60 to 66 in from the floor, 36 to 40 in apart, so the light falls evenly on your face.'],
  ['Beside a bed', '50 to 60 in from the floor. Sit up in bed first: the glass should be about level with your shoulder.'],
  ['Either side of a fireplace or painting', 'Level with the middle of the painting, 6 to 12 in from its edge.'],
]

export default function SizeGuide() {
  usePageTitle('Size and height guide')
  return (
    <div className="wrap guide">
      <div className="page-head">
        <h1>Size and height guide</h1>
        <p>Type in your room. The drawing is to scale.</p>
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
        <p className="soft">These are common rules of thumb, and every room is different. If you’re between two sizes, the larger one usually looks better.</p>
        <p>
          Not sure? <Link to="/contact">Send us a photo of the room</Link> and we’ll suggest a size.
        </p>
      </section>
    </div>
  )
}
