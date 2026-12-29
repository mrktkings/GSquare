import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { trackAddToCart } from '../lib/pixel.js'
import { useAccount } from './AccountContext.jsx'
import { inStock, photoOf, useCatalog } from './CatalogContext.jsx'

// Cart and wishlist live in the visitor's browser, as option ids (a design in one glass). Checkout
// sends the cart's ids and quantities to the server, which prices them itself. A logged-in customer's
// wishlist is also kept with their account.
const KEY = 'g-square:store:v1'
const ORDERS_KEY = 'g-square:orders:v1'
export const MAX_QTY = 20

const StoreContext = createContext(null)

// Shape check only; lines are matched against the catalogue once it has loaded.
function parse(saved) {
  const list = (value) => (Array.isArray(value) ? value : [])
  return {
    cart: list(saved?.cart)
      .filter((l) => typeof l?.variantId === 'string')
      .map((l) => ({ variantId: l.variantId, qty: Math.min(MAX_QTY, Math.max(1, l.qty | 0)) })),
    wishlist: list(saved?.wishlist).filter((id) => typeof id === 'string'),
  }
}

function load() {
  try {
    return parse(JSON.parse(localStorage.getItem(KEY)))
  } catch {
    return parse(null)
  }
}

// Orders placed in this browser, for the Track page.
export function savedOrders() {
  try {
    const list = JSON.parse(localStorage.getItem(ORDERS_KEY))
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}
export function rememberOrder(order) {
  try {
    localStorage.setItem(ORDERS_KEY, JSON.stringify([order, ...savedOrders().filter((o) => o.id !== order.id)].slice(0, 20)))
  } catch {
    // The email has the link too.
  }
}

// Shipping for an order of this size, after any code. The database does the same sum in place_order.
export const shippingFor = (amount, { shippingFee, freeFrom }) => (shippingFee > 0 && (freeFrom == null || amount < freeFrom) ? shippingFee : 0)

export function StoreProvider({ children }) {
  const { ready, failed, byVariant } = useCatalog()
  const [state, setState] = useState(load)
  const [cartOpen, setCartOpen] = useState(false)
  const { customer, saveWish } = useAccount()

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      // Private mode or blocked storage: the cart still works for this visit.
    }
  }, [state])

  // Keep several open tabs in step.
  useEffect(() => {
    const onStorage = (e) => e.key === KEY && setState(load())
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // Logging in shows the account's wishlist; logging out takes it off this browser.
  const was = useRef(null)
  useEffect(() => {
    if (customer && was.current !== customer.email) setState((s) => ({ ...s, wishlist: customer.wishlist }))
    if (!customer && was.current) setState((s) => ({ ...s, wishlist: [] }))
    was.current = customer?.email ?? null
  }, [customer])

  // Drop anything the shop no longer has, but only once it has loaded, so a slow connection never
  // empties the cart.
  useEffect(() => {
    if (!ready || failed) return
    setState((s) => {
      const cart = s.cart.filter((l) => byVariant.get(l.variantId)?.variant.price != null)
      const wishlist = s.wishlist.filter((id) => byVariant.has(id))
      return cart.length === s.cart.length && wishlist.length === s.wishlist.length ? s : { cart, wishlist }
    })
  }, [ready, failed, byVariant])

  const addToCart = useCallback(
    (variantId, qty = 1) => {
      const found = byVariant.get(variantId)
      if (!found) return
      trackAddToCart(found.product, found.variant.price, qty)
      setState((s) => {
        const existing = s.cart.find((l) => l.variantId === variantId)
        const cart = existing
          ? s.cart.map((l) => (l === existing ? { ...l, qty: Math.min(MAX_QTY, l.qty + qty) } : l))
          : [...s.cart, { variantId, qty }]
        return { ...s, cart }
      })
      setCartOpen(true)
    },
    [byVariant],
  )

  const setQty = useCallback((variantId, qty) => {
    setState((s) => ({
      ...s,
      cart: qty < 1 ? s.cart.filter((l) => l.variantId !== variantId) : s.cart.map((l) => (l.variantId === variantId ? { ...l, qty: Math.min(MAX_QTY, qty) } : l)),
    }))
  }, [])

  const clearCart = useCallback(() => setState((s) => ({ ...s, cart: [] })), [])
  const openCart = useCallback(() => setCartOpen(true), [])
  const closeCart = useCallback(() => setCartOpen(false), [])

  const toggleWish = useCallback(
    (variantId) => {
      const on = !state.wishlist.includes(variantId)
      setState((s) => ({ ...s, wishlist: [...(on ? [variantId] : []), ...s.wishlist.filter((id) => id !== variantId)] }))
      if (customer) saveWish(variantId, on)
    },
    [state.wishlist, customer, saveWish],
  )

  const value = useMemo(() => {
    const lines = state.cart.flatMap((l) => {
      const found = byVariant.get(l.variantId)
      if (found?.variant.price == null) return []
      const { product, variant } = found
      const max = Math.min(MAX_QTY, variant.stock ?? MAX_QTY)
      return [{ ...l, product, variant, price: variant.price, image: photoOf(product, variant), max, soldOut: !inStock(variant), over: inStock(variant) && l.qty > max }]
    })
    return {
      lines,
      // While the catalogue loads, count what's saved so the badge doesn't flicker.
      count: (ready ? lines : state.cart).reduce((n, l) => n + l.qty, 0),
      subtotal: lines.reduce((n, l) => n + l.qty * l.price, 0),
      wishlist: state.wishlist.map((id) => byVariant.get(id)).filter(Boolean),
      wishIds: state.wishlist,
      isWished: (variantId) => state.wishlist.includes(variantId),
      addToCart,
      setQty,
      clearCart,
      toggleWish,
      cartOpen,
      openCart,
      closeCart,
    }
  }, [state, ready, byVariant, cartOpen, addToCart, setQty, clearCart, toggleWish, openCart, closeCart])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export const useStore = () => useContext(StoreContext)
