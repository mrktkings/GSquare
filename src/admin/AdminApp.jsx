import { useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router'
import ErrorBoundary from '../components/ErrorBoundary.jsx'
import { BoxIcon, CloseIcon, ExternalIcon, GlassIcon, HomeIcon, LampIcon, MailIcon, MenuIcon, PeopleIcon, SignOutIcon, StoreIcon, TagIcon } from '../components/Icons.jsx'
import useLoad from '../hooks/useLoad.js'
import usePageTitle from '../hooks/usePageTitle.js'
import { backend } from '../lib/backend.js'
import { AuthProvider, useAuth } from './AuthContext.jsx'
import Customers from './Customers.jsx'
import CustomerView from './CustomerView.jsx'
import GlassLibrary from './GlassLibrary.jsx'
import LoginForm from './LoginForm.jsx'
import Messages from './Messages.jsx'
import Offers from './Offers.jsx'
import Orders from './Orders.jsx'
import OrderView from './OrderView.jsx'
import Overview from './Overview.jsx'
import ProductEditor from './ProductEditor.jsx'
import Products from './Products.jsx'
import StoreDetails from './StoreDetails.jsx'
import Subscribers from './Subscribers.jsx'
import { useLive } from './ui.jsx'
import '../styles/admin.css'

// Loaded only when someone opens /admin, so shoppers never download it.

function Gate({ title, children }) {
  return (
    <div className="gate">
      <div className="gate__box">
        <img src="/media/brand/logo.png" alt="G Square Home Decor" width="492" height="189" />
        <div className="gate__form">
          {title && <h1>{title}</h1>}
          {children}
        </div>
      </div>
    </div>
  )
}

// Paid orders waiting to be shipped, and messages nobody has opened, kept live beside the menu.
function useCounts() {
  const { pathname } = useLocation()
  const counts = useLoad(async () => {
    const [ship, unread] = await Promise.all([
      backend.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'paid'),
      backend.from('messages').select('id', { count: 'exact', head: true }).eq('read', false),
    ])
    return { ship: ship.count || 0, unread: unread.count || 0 }
  }, [pathname])
  const { reload } = counts
  useLive(reload)
  useEffect(() => {
    window.addEventListener('admin:recount', reload)
    return () => window.removeEventListener('admin:recount', reload)
  }, [reload])
  return counts.data ?? { ship: 0, unread: 0 }
}

const MENU = [
  ['/admin', 'Overview', HomeIcon],
  ['/admin/orders', 'Orders', BoxIcon, 'ship', 'to ship'],
  ['/admin/products', 'Products', LampIcon],
  ['/admin/glass', 'Glass library', GlassIcon],
  ['/admin/customers', 'Customers', PeopleIcon],
  ['/admin/messages', 'Messages', MailIcon, 'unread', 'unread'],
  ['/admin/offers', 'Offers', TagIcon],
  ['/admin/store', 'Store details', StoreIcon],
]
// What fits in the bar at the bottom of a phone; the rest is under More.
const ON_PHONE = ['/admin', '/admin/orders', '/admin/products', '/admin/messages']

function Nav() {
  const { user, signOut } = useAuth()
  const counts = useCounts()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [pathname])

  const item = ([to, label, Icon, key, says]) => (
    <NavLink key={to} to={to} end={to === '/admin'} className={ON_PHONE.includes(to) ? 'on-phone' : ''}>
      <Icon size={21} />
      <span>{label}</span>
      {counts[key] > 0 && (
        <span className="anav__n">
          {counts[key]}
          <span className="sr-only"> {says}</span>
        </span>
      )}
    </NavLink>
  )

  return (
    <aside className={`anav${open ? ' is-open' : ''}`}>
      <Link to="/admin" className="anav__brand" aria-label="Admin home">
        <img src="/media/brand/logo.png" alt="" width="492" height="189" />
      </Link>
      <nav aria-label="Admin">
        {MENU.map(item)}
        <button type="button" className="anav__more on-phone" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <CloseIcon size={21} /> : <MenuIcon size={21} />}
          <span>{open ? 'Close' : 'More'}</span>
        </button>
      </nav>
      <div className="anav__foot">
        <a href="/" target="_blank" rel="noreferrer">
          <ExternalIcon size={19} /> <span>View the shop</span>
        </a>
        <button type="button" onClick={signOut}>
          <SignOutIcon size={19} /> <span>Sign out</span>
        </button>
        <small title={user.email}>{user.email}</small>
      </div>
    </aside>
  )
}

function Admin() {
  usePageTitle('Admin')
  const { ready, user, isAdmin, failed, retry, signOut } = useAuth()
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname])

  if (!backend) {
    return (
      <Gate title="Admin">
        <p>The shop’s database isn’t connected. On your own computer, start the site with npm run dev.</p>
      </Gate>
    )
  }
  if (!ready) return <Gate />
  if (!user) {
    return (
      <Gate title="Admin login">
        <LoginForm />
      </Gate>
    )
  }
  if (failed) {
    return (
      <Gate title="Admin">
        <p>The shop’s database didn’t answer. Please try again in a moment.</p>
        <button type="button" className="btn btn--wide" onClick={retry}>
          Try again
        </button>
      </Gate>
    )
  }
  if (!isAdmin) {
    return (
      <Gate title="No access">
        <p>
          <strong>{user.email}</strong> isn’t an admin of this shop.
        </p>
        <p className="soft">
          To make it one, open Amplify → g-square → SQL Editor, choose production, run this, then reload this page:
        </p>
        <pre className="gate__code">insert into public.admins (user_id) values ('{user.id}') on conflict do nothing;</pre>
        <button type="button" className="btn btn--line btn--wide" onClick={signOut}>
          Sign out
        </button>
      </Gate>
    )
  }

  return (
    <div className="admin">
      <Nav />
      <main className="amain">
        {/* The inbox stays put while its messages open beside it. */}
        <ErrorBoundary key={pathname.startsWith('/admin/messages') ? 'messages' : pathname}>
          <Routes>
            <Route index element={<Overview />} />
            <Route path="orders" element={<Orders />} />
            <Route path="orders/:id" element={<OrderView />} />
            <Route path="products" element={<Products />} />
            <Route path="products/new" element={<ProductEditor key="new" />} />
            <Route path="products/:id" element={<ProductEditor key={pathname} />} />
            <Route path="glass" element={<GlassLibrary />} />
            <Route path="customers" element={<Customers />} />
            <Route path="customers/:email" element={<CustomerView />} />
            <Route path="subscribers" element={<Subscribers />} />
            <Route path="messages" element={<Messages />} />
            <Route path="messages/:id" element={<Messages />} />
            <Route path="offers" element={<Offers />} />
            <Route path="store" element={<StoreDetails />} />
            <Route path="*" element={<p className="soft">This admin page doesn’t exist.</p>} />
          </Routes>
        </ErrorBoundary>
      </main>
    </div>
  )
}

export default function AdminApp() {
  return (
    <AuthProvider>
      <Admin />
    </AuthProvider>
  )
}
