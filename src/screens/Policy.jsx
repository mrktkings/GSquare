import { Link, NavLink, useParams } from 'react-router'
import { POLICIES } from '../data/policies.js'
import usePageTitle from '../hooks/usePageTitle.js'
import NotFound from './NotFound.jsx'

export default function Policy() {
  const { slug } = useParams()
  const policy = POLICIES.find((p) => p.slug === slug)
  usePageTitle(policy?.title ?? 'Page not found')
  if (!policy) return <NotFound />
  return (
    <div className="wrap policy">
      <nav aria-label="Policies">
        {POLICIES.map((p) => (
          <NavLink key={p.slug} to={`/policies/${p.slug}`}>
            {p.title}
          </NavLink>
        ))}
      </nav>
      <article>
        <h1>{policy.title}</h1>
        {policy.blocks.map(([title, text]) => (
          <section key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
          </section>
        ))}
        <p>
          Questions? <Link to="/contact">Contact us</Link>.
        </p>
      </article>
    </div>
  )
}
