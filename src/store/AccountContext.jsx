import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { send } from '../lib/api.js'

// The customer who's logged in, if any. The login itself is a cookie only the server can read;
// this browser just remembers that there is one, so other visitors never ask the server.
const KEY = 'g-square:account:v1'
const AccountContext = createContext(null)

const remembered = () => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}
const remember = (on) => {
  try {
    if (on) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // They're logged in for this visit.
  }
}

export function AccountProvider({ children }) {
  // undefined while it's being checked, then the customer or null.
  const [customer, setCustomer] = useState(() => (remembered() ? undefined : null))
  const [failed, setFailed] = useState(false)

  const show = useCallback((next) => {
    remember(!!next)
    setCustomer(next)
  }, [])

  const reload = useCallback(async () => {
    setFailed(false)
    try {
      const res = await fetch('/api/account', { cache: 'no-store' })
      if (!res.ok) throw new Error(`The account answered ${res.status}.`)
      show((await res.json()).customer)
    } catch (e) {
      console.error(e)
      setFailed(true)
    }
  }, [show])

  useEffect(() => {
    if (remembered()) reload()
    // Logging in or out in another tab.
    const onStorage = (e) => e.key === KEY && (e.newValue ? reload() : setCustomer(null))
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [reload])

  const ask = useCallback(
    async (what, more = {}) => {
      try {
        return await send('account', { do: what, ...more })
      } catch (e) {
        if (e.loggedOut) show(null)
        throw e
      }
    },
    [show],
  )

  const value = useMemo(
    () => ({
      customer: customer ?? null,
      checking: customer === undefined && !failed,
      failed,
      reload,
      sendCode: (email) => ask('code', { email }),
      logIn: async (details) => show((await ask('login', details)).customer),
      logOut: async () => {
        await ask('logout')
        show(null)
      },
      saveAddress: async (address) => {
        const saved = (await ask('address', { address })).address
        setCustomer((c) => c && { ...c, address: saved })
      },
      saveWish: (variant, on) => ask('wish', { variant, on }).catch((e) => console.error('The wishlist wasn’t saved.', e)),
    }),
    [customer, failed, reload, ask, show],
  )
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>
}

export const useAccount = () => useContext(AccountContext)
