import { Suspense, useEffect } from 'react'
import { Outlet, useLocation, useNavigationType } from 'react-router'
import { trackPage } from '../lib/pixel.js'
import { useStore } from '../store/StoreContext.jsx'
import CartDrawer from './CartDrawer.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'
import Footer from './Footer.jsx'
import Header from './Header.jsx'

let firstPage = true

export default function Layout() {
  const { pathname, hash } = useLocation()
  const how = useNavigationType()
  const { cartOpen, closeCart } = useStore()

  useEffect(() => {
    closeCart()
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
    // Back and forward keep their place.
    else if (how !== 'POP') window.scrollTo(0, 0)
    if (firstPage) firstPage = false
    else trackPage(pathname)
  }, [pathname, hash, how, closeCart])

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header home={pathname === '/'} />
      <main id="main" tabIndex={-1}>
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<div className="page-wait" />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
      {cartOpen && <CartDrawer />}
    </>
  )
}
