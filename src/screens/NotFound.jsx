import { Link } from 'react-router'
import usePageTitle from '../hooks/usePageTitle.js'

export default function NotFound() {
  usePageTitle('Page not found')
  return (
    <div className="wrap note-page">
      <h1>We can’t find that page</h1>
      <p>It may have moved, or the light may no longer be on sale.</p>
      <Link to="/shop" className="btn">
        See all lighting
      </Link>
    </div>
  )
}
