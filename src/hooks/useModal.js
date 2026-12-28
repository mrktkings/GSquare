import { useEffect, useRef } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), video[controls], [tabindex]:not([tabindex="-1"])'

// Scroll lock, Escape to close, focus moved in on open, trapped, and restored on close.
export default function useModal(onClose, onKey) {
  const ref = useRef(null)
  const handlers = useRef({ onClose, onKey })
  handlers.current = { onClose, onKey }

  useEffect(() => {
    const opener = document.activeElement
    const root = ref.current
    document.body.classList.add('is-locked')
    // Leave focus alone if a field inside already took it (autoFocus).
    if (!root?.contains(document.activeElement)) root?.querySelector(FOCUSABLE)?.focus({ preventScroll: true })

    const onKeyDown = (e) => {
      if (e.key === 'Escape') return handlers.current.onClose()
      if (e.key === 'Tab' && root) {
        const items = [...root.querySelectorAll(FOCUSABLE)]
        if (!items.length) return
        const first = items[0]
        const last = items[items.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
        return
      }
      handlers.current.onKey?.(e)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.classList.remove('is-locked')
      if (opener && opener.focus) opener.focus({ preventScroll: true })
    }
  }, [])

  return ref
}
