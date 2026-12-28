import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'

// Pages loaded on demand have hashed file names that change with each deploy. A visitor who had
// the site open before a deploy asks for the old ones; reload once to pick up the new site instead
// of showing an error.
window.addEventListener('vite:preloadError', (event) => {
  try {
    // Only once in a while, so a real outage can't cause a reload loop.
    if (Date.now() - Number(sessionStorage.getItem('g-square:reloaded') || 0) < 10000) return
    sessionStorage.setItem('g-square:reloaded', String(Date.now()))
  } catch {
    return
  }
  event.preventDefault()
  window.location.reload()
})

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
