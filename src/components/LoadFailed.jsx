import { useCatalog } from '../store/CatalogContext.jsx'

export default function LoadFailed() {
  const { reload } = useCatalog()
  return (
    <div className="empty">
      <h2>The shop didn’t load</h2>
      <p>Check your connection and try again.</p>
      <button type="button" className="btn" onClick={reload}>
        Try again
      </button>
    </div>
  )
}
