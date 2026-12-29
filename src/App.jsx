import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import Layout from './components/Layout.jsx'
import Home from './screens/Home.jsx'
import NotFound from './screens/NotFound.jsx'
import Product from './screens/Product.jsx'
import Shop from './screens/Shop.jsx'
import { AccountProvider } from './store/AccountContext.jsx'
import { CatalogProvider } from './store/CatalogContext.jsx'
import { StoreProvider } from './store/StoreContext.jsx'

// Pages people land on (home, a collection, a product) are in the main bundle. The rest are
// fetched when first opened; the admin is never downloaded by shoppers at all.
// A new page needs a line in src/data/pages.js too.
const Glass = lazy(() => import('./screens/Glass.jsx'))
const Custom = lazy(() => import('./screens/Custom.jsx'))
const SizeGuide = lazy(() => import('./screens/SizeGuide.jsx'))
const About = lazy(() => import('./screens/About.jsx'))
const Craftsmanship = lazy(() => import('./screens/Craftsmanship.jsx'))
const Faq = lazy(() => import('./screens/Faq.jsx'))
const Contact = lazy(() => import('./screens/Contact.jsx'))
const Policy = lazy(() => import('./screens/Policy.jsx'))
const Wishlist = lazy(() => import('./screens/Wishlist.jsx'))
const Checkout = lazy(() => import('./screens/Checkout.jsx'))
const Order = lazy(() => import('./screens/Order.jsx'))
const Account = lazy(() => import('./screens/Account.jsx'))
const Track = lazy(() => import('./screens/Track.jsx'))
const AdminApp = lazy(() => import('./admin/AdminApp.jsx'))

export default function App() {
  return (
    <BrowserRouter>
      <CatalogProvider>
        <AccountProvider>
          <StoreProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Home />} />
                <Route path="shop" element={<Shop />} />
                <Route path="shop/:category" element={<Shop />} />
                <Route path="rooms/:room" element={<Shop />} />
                <Route path="glass" element={<Glass />} />
                <Route path="glass/:glass" element={<Shop />} />
                <Route path="products/:slug" element={<Product />} />
                <Route path="custom" element={<Custom />} />
                <Route path="size-guide" element={<SizeGuide />} />
                <Route path="about" element={<About />} />
                <Route path="craftsmanship" element={<Craftsmanship />} />
                <Route path="faq" element={<Faq />} />
                <Route path="contact" element={<Contact />} />
                <Route path="policies/:slug" element={<Policy />} />
                <Route path="wishlist" element={<Wishlist />} />
                <Route path="account" element={<Account />} />
                <Route path="track" element={<Track />} />
                <Route path="checkout" element={<Checkout />} />
                <Route path="orders/:id" element={<Order />} />
                <Route path="*" element={<NotFound />} />
              </Route>
              <Route
                path="admin/*"
                element={
                  <ErrorBoundary>
                    <Suspense fallback={null}>
                      <AdminApp />
                    </Suspense>
                  </ErrorBoundary>
                }
              />
            </Routes>
          </StoreProvider>
        </AccountProvider>
      </CatalogProvider>
    </BrowserRouter>
  )
}
