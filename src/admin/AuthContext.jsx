import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { backend } from '../lib/backend.js'

// Who's signed in to the admin. Only the shop's team signs in (LoginForm.jsx); customers
// check out without an account, so nothing outside src/admin uses this.
// Having a login isn't enough: its id must be in the database's admins table.
const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  // undefined while a saved session is read back, then the signed-in person or null.
  const [user, setUser] = useState(backend ? undefined : null)
  // Remembers who was checked, so one person's answer never counts for another.
  const [checked, setChecked] = useState({ id: null, isAdmin: false, failed: false })
  const [tries, setTries] = useState(0)
  const userId = user?.id ?? null

  useEffect(() => {
    if (!backend) return
    const show = (session) => setUser(session?.user ?? null)
    // Later changes: signing in or out here or in another tab, or the session ending.
    const stop = backend.auth.$store.subscribe(({ data, isPending }) => !isPending && show(data?.session))
    backend.auth.getSession().then(({ data }) => show(data?.session), () => show(null))
    return stop
  }, [])

  useEffect(() => {
    if (!userId) return setChecked({ id: null, isAdmin: false, failed: false })
    let live = true
    backend.rpc('is_admin').then(({ data, error }) => {
      if (!live) return
      if (error) console.error('Couldn’t check for admin access.', error)
      setChecked({ id: userId, isAdmin: data === true, failed: Boolean(error) })
    })
    return () => {
      live = false
    }
  }, [userId, tries])

  const value = useMemo(() => {
    const known = checked.id === userId
    return {
      ready: user !== undefined && (!userId || known),
      user: user ?? null,
      isAdmin: known && checked.isAdmin,
      // The check itself didn't work (no connection, or the database is paused).
      failed: known && checked.failed,
      retry: () => setTries((n) => n + 1),
      signOut: () => backend.auth.signOut(),
    }
  }, [user, userId, checked])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
