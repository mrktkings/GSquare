import { useCallback, useEffect, useState } from 'react'

// Runs an async loader when its inputs change and keeps the latest result.
// `reload` re-runs it without blanking what's on screen.
export default function useLoad(loader, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let live = true
    setState((s) => ({ ...s, loading: true }))
    loader().then(
      (data) => live && setState({ data, error: null, loading: false }),
      (error) => {
        console.error(error)
        if (live) setState((s) => ({ ...s, error, loading: false }))
      },
    )
    return () => {
      live = false
    }
    // The caller lists the loader's inputs, like useEffect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { ...state, reload }
}
